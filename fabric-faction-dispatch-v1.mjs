export const dispatchLabels = {
  AGUARDANDO: 'Aguardando aceite',
  ACEITO: 'Aceito pela facção',
  AJUSTE: 'Ajuste solicitado',
  CANCELADO: 'Cancelado'
};
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
})[char]);
const date = value => value ? value.split('-').reverse().join('/') : '—';

export function dispatchLinesMarkup(order) {
  return '<ul>'+order.lines.map(line=>'<li>'+esc(line.reference)+' · '+esc(line.name)+
    ' <strong>'+esc(line.quantity)+' pç</strong> · '+esc(line.delivered)+' entregues</li>').join('')+'</ul>';
}

export function dispatchHistoryMarkup(order) {
  return '<details><summary>Histórico do pedido</summary><ol>'+order.events.map(event=>
    '<li>'+esc(dispatchLabels[event.status])+' · '+esc(event.author)+' · '+
    esc(new Date(event.at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}))+
    (event.due_on?' · Prazo '+esc(date(event.due_on)):'')+
    (event.note?' · '+esc(event.note):'')+'</li>').join('')+'</ol></details>';
}

export function dispatchStatus(order) {
  if (order.order_status === 'CANCELADA') return 'Cancelado';
  if (order.order_status === 'CONCLUIDA') return 'Concluído';
  return dispatchLabels[order.status];
}

export function buildDispatchChoices(rows, items, orders, priceForRecipe) {
  const active = new Set(orders.filter(row=>['ABERTA','PARCIAL','ENVIADA'].includes(row.status)).map(row=>row.id));
  const open = new Map();
  for (const item of items) {
    if (active.has(item.order_id)) {
      const key = String(item.source_item_key);
      open.set(key,(open.get(key) ?? 0)+Number(item.ordered_pieces));
    }
  }
  return rows.filter(row=>row.ready && row.recipe && Number.isSafeInteger(row.toOrder) && row.toOrder>0 && row.source.asOf)
    .map(row=>({
      reference:row.key, name:row.name, max:row.toOrder, asOf:row.source.asOf,
      recipe_id:row.recipe.id, expected_open:open.get(row.key) ?? 0,
      planned_price_per_m:priceForRecipe(row.recipe)
    }));
}

export function buildMapDispatchChoices(demand, state, priceForRecipe, includes=()=>true) {
  const activeFabrics=new Set(state.fabric.filter(fabric=>fabric.active).map(fabric=>fabric.id));
  const rows=demand.rows.map(row=>{
    const recipes=state.recipes.filter(recipe=>recipe.active&&String(recipe.product_reference)===row.reference&&
      Number(recipe.consumption_m_per_piece)>0&&activeFabrics.has(recipe.fabric_id));
    const recipe=recipes.length===1&&includes(row.reference)?recipes[0]:null;
    return {key:row.reference,name:row.name,ready:true,recipe,toOrder:row.quantity,source:{asOf:demand.asOf},
      reason:!includes(row.reference)?'Referência fora da previsão de facção':
        recipes.length>1?'Mais de uma ficha técnica ativa. Confira a ficha.':
        !recipe?'Ficha técnica ativa com tecido vinculado pendente':'Posição ou quantidade a conferir'};
  });
  const eligible=new Map(buildDispatchChoices(rows,state.items,state.orders,priceForRecipe).map(row=>[row.reference,row]));
  return rows.map(row=>eligible.get(row.key)||{reference:row.key,name:row.name,max:row.toOrder,reason:row.reason,
    needsRecipe:includes(row.key)&&!row.recipe});
}

// Reuse existing records, including inactive ones, instead of creating duplicate fichas.
export function dispatchRecipeOptions(row,state) {
  if(!state.canManagePurchases||!row.needsRecipe)return [];
  const existing=state.recipes.filter(recipe=>String(recipe.product_reference)===row.reference);
  const active=existing.filter(recipe=>recipe.active);
  const candidates=active.length?active:existing;
  return candidates.length?candidates.map(recipe=>({id:recipe.id,label:'Editar ficha · '+
    (state.fabric.find(fabric=>fabric.id===recipe.fabric_id)?.name||'conferir tecido')+
    (recipe.active?'':' · inativa')})):[{id:'',label:'Cadastrar ficha técnica'}];
}

export function bindDispatchActions(host, orders, rpc, refresh) {
  for (const form of host.querySelectorAll('[data-faction-respond]')) {
    const order = orders.find(item=>item.id===form.dataset.factionRespond);
    let key = null;
    let previous;
    form.onsubmit = async event => {
      event.preventDefault();
      if (form.dataset.saving==='yes') return;
      const action=event.submitter.value;
      const note=action==='AJUSTE' ? form.elements.note.value.trim() : '';
      const notice=form.querySelector('[role=status]');
      if(action==='AJUSTE'&&!note) {
        notice.textContent='Informe o prazo ou as quantidades que precisam de ajuste.';
        form.elements.note.focus();
        return;
      }
      const signature=JSON.stringify([action,note]);
      if(signature!==previous){key=crypto.randomUUID();previous=signature;}
      const controls=[...form.querySelectorAll('button,textarea')];
      form.dataset.saving='yes';
      controls.forEach(control=>{control.disabled=true;});
      try {
        await rpc('fabric_faction_dispatch_response',{
          p_order:order.id,p_revision:order.revision,p_key:key,p_action:action,p_note:note
        });
        notice.textContent=action==='ACEITO'?'Aceite registrado.':'Ajuste enviado à GAO.';
        try{await refresh();}catch{notice.textContent+=' Atualize a página para ver o novo status.';}
      } catch(error) {notice.textContent=error.message;}
      finally{delete form.dataset.saving;controls.forEach(control=>{control.disabled=false;});}
    };
  }
}

export function factionDispatchInbox(orders) {
  return orders.map(order=>'<section class="card"><h2>Pedido '+esc(order.number)+' · '+esc(dispatchStatus(order))+'</h2>'+
    '<p>Prazo combinado '+esc(date(order.due_on))+'</p>'+dispatchLinesMarkup(order)+
    (order.status==='AGUARDANDO' && order.order_status==='ABERTA'?
      '<form data-faction-respond="'+esc(order.id)+'"><button type="submit" value="ACEITO">Receber e aceitar pedido</button>'+
      '<details><summary>Solicitar ajuste</summary><label>O que precisa mudar? <textarea name="note" maxlength="1000"></textarea></label>'+
      '<button type="submit" value="AJUSTE">Pedir ajuste à GAO</button></details><p role="status"></p></form>':'')+
    dispatchHistoryMarkup(order)+'</section>').join('');
}

export function bindGaoDispatch({state,rpc,reload,demand,choices,draw,editRecipe}) {
  let current;
  const refresh = async () => {
    await reload();
    window.dispatchEvent(new Event('gao-production-updated'));
    draw();
  };
  function modal(title) {
    const dialog=document.createElement('dialog');
    dialog.className='fw-buy-dialog fw-recipe-dialog';
    dialog.style.width='min(46rem, calc(100% - 24px))';
    dialog.style.maxHeight='90dvh';
    dialog.setAttribute('aria-labelledby','fw-dispatch-title');
    dialog.innerHTML='<header class="fw-modal-head"><h2 id="fw-dispatch-title">'+esc(title)+'</h2><button type="button" aria-label="Fechar">×</button></header>'+
      '<p role="status" aria-live="polite"></p><div data-dispatch-content></div>';
    dialog.querySelector('button').onclick=()=>dialog.close();
    dialog.addEventListener('cancel',event=>{if(dialog.dataset.saving==='yes')event.preventDefault();});
    dialog.addEventListener('close',()=>{dialog.remove();if(current===dialog)current=null;});
    document.body.append(dialog);
    dialog.showModal();
    current=dialog;
    return dialog;
  }

  async function loading(dialog, action) {
    if(dialog.dataset.saving==='yes')return;
    dialog.dataset.saving='yes';
    const notice=dialog.querySelector('[role=status]');
    const controls=[...dialog.querySelectorAll('button,input,textarea')].filter(control=>!control.disabled);
    controls.forEach(control=>{control.disabled=true;});
    try{await action(notice);}catch(error){notice.textContent=error.message;}
    finally{delete dialog.dataset.saving;controls.forEach(control=>{control.disabled=false;});}
  }

  async function submitOrder(dialog, form, fields, original) {
    const refs=fields.getAll('reference');
    const current=demand();
    if(!current||current.scenario!==original.scenario||current.asOf!==original.asOf) {
      throw Error('A visão ou a posição do Mapa mudou. Reabra a lista antes de enviar.');
    }
    const byRef=new Map(choices(current).map(row=>[row.reference,row]));
    const selection=refs.map((ref)=>{
      const row=byRef.get(ref);
      const quantity=Number(fields.get('quantity-'+ref));
      if(!row || row.reason || !Number.isSafeInteger(quantity) || quantity<1 || quantity>row.max) {
        throw Error('O saldo mudou ou a quantidade é inválida. Confira a referência '+ref+'.');
      }
      return {...row,quantity};
    });
    if(!selection.length || selection.length>100)throw Error('Selecione de 1 a 100 referências.');
    const asOf=selection[0].asOf;
    if(selection.some(line=>line.asOf!==asOf))throw Error('Use itens da mesma posição do Mapa.');
    const args={p_org:state.org,p_as_of:asOf,p_due:fields.get('due'),p_email:fields.get('email'),
      p_lines:selection.map(({reference,recipe_id,expected_open,planned_price_per_m,quantity})=>
        ({reference,recipe_id,expected_open,planned_price_per_m,quantity}))};
    const signature=JSON.stringify(args);
    if(form.dataset.signature!==signature){
      form.dataset.signature=signature;
      form.dataset.key=crypto.randomUUID();
    }
    await rpc('fabric_faction_dispatch_send',{...args,p_key:form.dataset.key});
    dialog.querySelector('[data-dispatch-content]').replaceChildren();
    dialog.querySelector('[role=status]').textContent='Pedido enviado. Aguardando aceite da facção.';
    try{await refresh();}catch{dialog.querySelector('[role=status]').textContent+=' Atualize o Mapa para conferir o saldo.';}
  }

  function send(selected) {
    if(!state.canOperateFaction)throw Error('Seu perfil não pode enviar pedidos à facção.');
    const dialog=modal('Autorizar e enviar à facção');
    const map=demand();
    const original=map?{...map}:null;
    const data=original?choices(original):[];
    const content=dialog.querySelector('[data-dispatch-content]');
    if(!data.length){
      content.textContent='Nenhuma referência com saldo a pedir nesta visão do Mapa.';
      return;
    }
    const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
    content.innerHTML=`<style>
      .fw-dispatch-form {display:grid;gap:12px;padding:0 18px 16px}
      .fw-dispatch-form label {display:grid;gap:4px;min-width:0}
      .fw-dispatch-fields,.fw-dispatch-row {display:grid;gap:12px;grid-template-columns:minmax(0,2fr) minmax(0,1fr)}
      .fw-dispatch-form input:not([type="checkbox"]) {width:100%;min-width:0;box-sizing:border-box}
      .fw-dispatch-list {max-height:36dvh;overflow:auto;border:1px solid #c4d7e6;border-radius:8px}
      .fw-dispatch-row {align-items:center;padding:10px 12px;border-bottom:1px solid #c4d7e6}
      .fw-dispatch-row[hidden] {display:none}
      .fw-dispatch-row:last-child {border-bottom:0}
      .fw-dispatch-form .fw-dispatch-choice {display:flex;align-items:flex-start;gap:8px;overflow-wrap:anywhere}
      .fw-dispatch-choice input {margin-top:.25em}
      .fw-dispatch-choice small {display:block}
      .fw-dispatch-pending {display:grid;gap:6px}
      .fw-dispatch-pending button {text-align:left;white-space:normal}
      .fw-dispatch-footer {display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px}
      @media(max-width:520px) {
        .fw-dispatch-form {padding:0 10px 12px}
        .fw-dispatch-fields {grid-template-columns:1fr}
        .fw-dispatch-row {gap:8px;grid-template-columns:minmax(0,1fr) minmax(5.5rem,28%)}
      }
    </style>
    <form class="fw-dispatch-form">
      <div class="fw-dispatch-fields">
        <label>Conta que vai receber o pedido<input name="email" type="email" maxlength="254" placeholder="E-mail de acesso ao Portal" required></label>
        <label>Prazo de entrega<input name="due" type="date" min="${today}" required></label>
      </div>
      <small data-dispatch-ready><strong>${original.scenario==='projection'?'Projeção com movimentações':'Compra pela posição atual'}</strong> ·
        ${data.length} referências · ${data.filter(row=>!row.reason).length} prontas para envio.
        O aceite aparece em Pedidos recebidos na conta informada.</small>
      <label>Buscar referência ou peça <input type="search" data-dispatch-search></label>
      <div class="fw-dispatch-list"></div>
      <div class="fw-dispatch-footer"><output data-dispatch-total aria-live="polite"></output>
        <button type="submit">Confirmar envio à facção</button></div>
    </form>`;
    const form=content.querySelector('form');
    const format=new Intl.NumberFormat('pt-BR');
    const submit=form.querySelector('[type=submit]');
    let boxes=[],stale=false;
    const list=form.querySelector('.fw-dispatch-list');
    const search=form.querySelector('[data-dispatch-search]');
    const filter=()=>{
      const query=search.value.trim().toLocaleLowerCase('pt-BR');
      for(const row of list.querySelectorAll('[data-dispatch-row]')){
        row.hidden=!row.querySelector('[name=reference]').checked&&!row.textContent.toLocaleLowerCase('pt-BR').includes(query);
      }
    };
    const summary=()=>{
      const selected=boxes.filter(box=>box.checked);
      const total=selected.reduce((sum,box)=>sum+(form.elements.namedItem('quantity-'+box.value).valueAsNumber||0),0);
      form.querySelector('[data-dispatch-total]').textContent=format.format(selected.length)+' selecionadas · '+format.format(total)+' pç';
      submit.disabled=stale||!selected.length;
    };
    const renderRows=()=>{
      const currentMap=demand();
      if(!currentMap||currentMap.scenario!==original.scenario||currentMap.asOf!==original.asOf){
        stale=true;
        submit.disabled=true;
        form.querySelector('[data-dispatch-ready]').textContent='A visão ou a posição do Mapa mudou. Reabra a lista antes de enviar.';
        return;
      }
      const saved=new Map(boxes.map(box=>[box.value,{checked:box.checked,
        quantity:form.elements.namedItem('quantity-'+box.value)?.value}]));
      const scroll=list.scrollTop;
      const rows=choices(currentMap);
      list.innerHTML=rows.map(row=>{
        const previous=saved.get(row.reference);
        const checked=!row.reason&&(previous?previous.checked:!boxes.length&&row.reference===selected);
        const quantity=previous?.quantity??row.max;
        const options=typeof editRecipe==='function'?dispatchRecipeOptions(row,state):[];
        return `<div class="fw-dispatch-row" data-dispatch-row>
          <label class="fw-dispatch-choice"><input type="checkbox" name="reference" value="${esc(row.reference)}" ${row.reason?'disabled':checked?'checked':''}>
            <span><strong>${esc(row.reference)} · ${esc(row.name)}</strong><small>Saldo a pedir ${esc(row.max)} pç</small></span>
          </label>
          ${row.reason?`<div class="fw-dispatch-pending"><small>${esc(row.reason)}</small>${options.map(option=>
            `<button type="button" data-dispatch-recipe-ref="${esc(row.reference)}" data-dispatch-recipe-id="${esc(option.id)}">${esc(option.label)}</button>`).join('')}</div>`:
            `<label>Enviar (pç)<input type="number" name="quantity-${esc(row.reference)}" value="${esc(quantity)}" min="1" max="${esc(row.max)}" step="1" required aria-label="Quantidade ${esc(row.reference)}" ${checked?'':'disabled'}></label>`}
        </div>`;
      }).join('');
      boxes=[...list.querySelectorAll('[name=reference]')];
      for(const box of boxes)box.onchange=()=>{
        const quantity=form.elements.namedItem('quantity-'+box.value);
        if(quantity)quantity.disabled=!box.checked;
        filter();
      };
      for(const button of list.querySelectorAll('[data-dispatch-recipe-ref]'))button.onclick=()=>{
        const row=rows.find(row=>row.reference===button.dataset.dispatchRecipeRef);
        editRecipe(row.reference,button.dataset.dispatchRecipeId||null,button,{
          productName:row.name,allowStatus:true,
          onSaved:()=>{
            if(!dialog.isConnected)return;
            dialog.querySelector('[role=status]').textContent='Ficha salva. Confira a referência e selecione a quantidade para enviar.';
            renderRows();
          }
        });
      };
      form.querySelector('[data-dispatch-ready]').textContent=(original.scenario==='projection'?'Projeção com movimentações':'Compra pela posição atual')+
        ' · '+rows.length+' referências · '+rows.filter(row=>!row.reason).length+' prontas para envio. O aceite aparece em Pedidos recebidos na conta informada.';
      summary();filter();list.scrollTop=scroll;
    };
    form.onchange=summary;
    form.oninput=summary;
    renderRows();
    search.oninput=filter;
    form.onsubmit=event=>{event.preventDefault();const fields=new FormData(form);return loading(dialog,()=>submitOrder(dialog,form,fields,original));};
  }

  async function track() {
    const dialog=modal('Pedidos enviados à facção');
    const content=dialog.querySelector('[data-dispatch-content]');
    const load=async () => {
      content.textContent='Consultando pedidos…';
      const orders=await rpc('fabric_faction_dispatch_list',{p_org:state.org});
      if(!dialog.isConnected)return;
      content.innerHTML=orders.map(order=>'<article><h3>Pedido '+esc(order.number)+' · '+esc(dispatchStatus(order))+'</h3>'+
        '<p>'+esc(order.name)+' · Prazo '+esc(date(order.due_on))+'</p>'+dispatchLinesMarkup(order)+dispatchHistoryMarkup(order)+
        (state.canOperateFaction&&order.status==='AJUSTE'&&order.order_status==='ABERTA'?
          '<details open><summary>Responder ao ajuste</summary><form data-dispatch-revise="'+esc(order.id)+'">'+
          '<label>Prazo <input name="due" type="date" required value="'+esc(order.due_on)+'"></label>'+
          order.lines.map(line=>'<label>'+esc(line.name)+' <input type="number" value="'+esc(line.quantity)+
            '" max="'+esc(line.quantity)+'" min="1" step="1" required name="'+esc(line.id)+'"></label> ').join('')+
          '<label>Decisão da GAO <textarea name="note" required maxlength="1000"></textarea></label> '+
          '<button type="submit" value="revise">Reenviar para aceite</button> '+
          '<button type="submit" value="cancel" formnovalidate>Cancelar saldo do pedido</button></form></details>':'')+
        '</article>').join('')||'<p>Nenhum pedido enviado pelo Mapa.</p>';
      for(const form of content.querySelectorAll('[data-dispatch-revise]'))form.onsubmit=event=>{
        event.preventDefault();
        if(dialog.dataset.saving==='yes')return;
        const order=orders.find(item=>item.id===form.dataset.dispatchRevise);
        const values=new FormData(form);
        if(!values.get('note').trim()){dialog.querySelector('[role=status]').textContent='Informe a decisão da GAO.';return;}
        const cancel=event.submitter.value==='cancel';
        if(cancel&&!window.confirm('Cancelar este pedido e devolver as peças ao saldo a pedir?'))return;
        const args={p_org:state.org,p_order:order.id,p_revision:order.revision,p_due:cancel?null:values.get('due'),
          p_lines:cancel?[]:order.lines.map(line=>({id:line.id,quantity:Number(values.get(line.id))})),p_note:values.get('note').trim()};
        const signature=JSON.stringify(args);
        if(signature!==form.dataset.signature){form.dataset.signature=signature;form.dataset.key=crypto.randomUUID();}
        return loading(dialog,async notice=>{
          await rpc('fabric_faction_dispatch_revision',{...args,p_key:form.dataset.key});
          notice.textContent=cancel?'Pedido cancelado.':'Pedido revisado e reenviado.';
          try{await refresh();await load();}catch{notice.textContent+=' Atualize o Mapa para conferir o registro.';}
        });
      };
    };
    await loading(dialog,load);
  }

  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-faction-new-dispatch],[data-faction-track-dispatch]');
    if(!button||current)return;
    try{
      if(!state.loaded||!state.org)throw Error('Aguarde o carregamento da posição de Enxoval.');
      if(button.hasAttribute('data-faction-new-dispatch'))send(button.dataset.factionNewDispatch);
      else track();
    }catch(error){window.alert(error.message);}
  });
}
