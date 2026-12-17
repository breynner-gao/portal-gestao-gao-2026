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
export const MAX_DISPATCH_QUANTITY=100000;
export const MAX_DISPATCH_REFERENCES=100;
export function matchingDispatchReferences(rows,query='') {
  const key=String(query).trim().toLocaleLowerCase('pt-BR');
  return rows.filter(row=>!key||(row.reference+' '+row.name).toLocaleLowerCase('pt-BR').includes(key)).map(row=>row.reference);
}

export function resolveDispatchSelection(refs,quantityFor,rows) {
  if(!refs.length||refs.length>MAX_DISPATCH_REFERENCES)throw Error('Selecione de 1 a 100 referências por pedido.');
  if(new Set(refs).size!==refs.length)throw Error('Há referências repetidas na seleção. Reabra a lista.');
  const byRef=new Map(rows.map(row=>[row.reference,row]));
  return refs.map(ref=>{
    const row=byRef.get(ref),quantity=Number(quantityFor(ref));
    if(!row||row.reason||!Number.isSafeInteger(quantity)||quantity<1||quantity>MAX_DISPATCH_QUANTITY){
      throw Error('Confira a referência '+ref+': use de 1 a 100.000 peças inteiras e uma ficha técnica válida.');
    }
    return {...row,quantity};
  });
}

export function dispatchReceiptMarkup(result,selection,email,due) {
  const total=Number.isSafeInteger(result.piece_count)&&result.piece_count>0?result.piece_count:selection.reduce((sum,row)=>sum+row.quantity,0);
  const count=Number.isSafeInteger(result.item_count)&&result.item_count>0?result.item_count:selection.length,format=new Intl.NumberFormat('pt-BR');
  return `<section class="fw-dispatch-success" role="status" aria-live="polite">
    <h3>${result.created===false?'Pedido já confirmado':'Pedido enviado com sucesso!'}</h3>
    <p data-dispatch-protocol>${result.order_number?'Pedido nº '+esc(result.order_number):'Protocolo '+esc(result.order_id)}</p>
    <p><strong>${format.format(count)} ${count===1?'referência':'referências'} · ${format.format(total)} ${total===1?'peça':'peças'}</strong></p>
    <p>Disponível no Portal da Facção para <strong>${esc(email)}</strong>.<br>Prazo de entrega: <strong>${esc(date(due))}</strong>.</p>
    <p>Aguardando o aceite da facção.${result.created===false?' A tentativa foi reconhecida; nenhum pedido duplicado foi criado.':''}</p>
    <small data-dispatch-refresh-note></small>
    <div class="fw-dispatch-footer"><button type="button" data-dispatch-done>Concluído</button><button type="button" data-dispatch-follow>Acompanhar pedido</button></div>
  </section>`;
}

export function dispatchLinesMarkup(order) {
  return '<ul>'+order.lines.map(line=>'<li>'+esc(line.reference)+' · '+esc(line.name)+
    ' <strong>'+esc(line.quantity)+' pç</strong> · '+esc(line.delivered)+' entregues</li>').join('')+'</ul>';
}

export function dispatchHistoryMarkup(order) {
  return '<details class="fw-dispatch-history"><summary>Histórico do pedido</summary><ol>'+order.events.map(event=>
    '<li>'+esc(event.status==='ACEITO'&&event.administrative?'Aceite administrativo GAO':dispatchLabels[event.status])+' · '+esc(event.author)+' · '+
    esc(new Date(event.at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}))+
    (event.revision?' · Versão '+esc(event.revision):'')+
    (event.due_on?' · Prazo '+esc(date(event.due_on)):'')+
    (event.note?' · '+esc(event.note):'')+'</li>').join('')+'</ol></details>';
}

export function dispatchStatus(order) {
  if (order.order_status === 'CANCELADA') return 'Cancelado';
  if (order.order_status === 'CONCLUIDA') return 'Concluído';
  if (order.status==='AGUARDANDO'&&order.revision>1) return 'Aguardando novo aceite';
  if (order.status==='ACEITO'&&[...(order.events||[])].reverse().find(event=>event.status==='ACEITO'&&event.revision===order.revision)?.administrative) return 'Aceite administrativo GAO';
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
  for(const input of host.querySelectorAll('[data-inbox-search]')) {
    const card=input.closest('[data-dispatch-order]');
    const rows=[...card.querySelectorAll('[data-dispatch-line]')];
    input.oninput=()=>{
      const query=input.value.trim().toLocaleLowerCase('pt-BR');let visible=0;
      for(const row of rows){row.hidden=!!query&&!row.dataset.search.includes(query);if(!row.hidden)visible++;}
      card.querySelector('[data-dispatch-visible]').textContent=visible+' de '+rows.length+' referências';
      card.querySelector('[data-dispatch-no-match]').hidden=visible>0;
    };
  }
  for (const form of host.querySelectorAll('[data-faction-respond]')) {
    const order = orders.find(item=>item.id===form.dataset.factionRespond);
    let key = null;
    let previous;
    form.onsubmit = async event => {
      event.preventDefault();
      if (form.dataset.saving==='yes') return;
      const action=event.submitter.value;
      const note=action==='AJUSTE'||form.dataset.admin==='yes' ? form.elements.note.value.trim() : '';
      const notice=form.querySelector('[role=status]');
      if((action==='AJUSTE'||form.dataset.admin==='yes')&&!note) {
        notice.textContent=form.dataset.admin==='yes'?'Informe a justificativa do aceite administrativo.':'Informe o prazo ou as quantidades que precisam de ajuste.';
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
  const format=value=>Number(value||0).toLocaleString('pt-BR');
  return orders.map(order=>{
    const total=order.lines.reduce((sum,line)=>sum+Number(line.quantity||0),0);
    const received=order.lines.reduce((sum,line)=>sum+Number(line.delivered||0),0);
    const pending=order.lines.reduce((sum,line)=>sum+Math.max(0,Number(line.quantity||0)-Number(line.delivered||0)),0);
    const open=order.status==='AGUARDANDO'&&['ABERTA','PARCIAL','ENVIADA'].includes(order.order_status);
    const state=order.order_status==='CANCELADA'?'CANCELADO':order.order_status==='CONCLUIDA'?'CONCLUIDO':order.status;
    const action=open&&order.can_admin_accept?
      '<form class="fw-dispatch-accept" data-faction-respond="'+esc(order.id)+'" data-admin="yes"><div><strong>Aceite administrativo</strong><p>Fica registrado em seu nome, separado do aceite da facção.</p></div><label>Justificativa do aceite administrativo<textarea name="note" rows="2" required maxlength="1000" placeholder="Informe o motivo e o que foi conferido"></textarea></label><button type="submit" value="ACEITO">Registrar aceite administrativo</button><p role="status" aria-live="polite"></p></form>':
      open&&order.can_respond!==false?'<form class="fw-dispatch-accept" data-faction-respond="'+esc(order.id)+'"><div><strong>Confira as peças e confirme o pedido</strong><p>Seu aceite vale para a versão '+esc(order.revision||1)+' exibida abaixo.</p></div><button type="submit" value="ACEITO">Receber e aceitar pedido</button><details><summary>Solicitar ajuste</summary><label>O que precisa mudar? <textarea name="note" rows="2" maxlength="1000"></textarea></label><button type="submit" value="AJUSTE">Pedir ajuste à GAO</button></details><p role="status" aria-live="polite"></p></form>':'';
    return '<article class="fw-dispatch-order" data-dispatch-order="'+esc(order.id)+'"><header class="fw-dispatch-order-head"><div><small>ORDEM DE PRODUÇÃO</small><h3>Pedido '+esc(order.number)+'</h3></div><span class="fw-dispatch-badge" data-status="'+esc(state)+'">'+esc(dispatchStatus(order))+'</span></header>'+
      '<dl class="fw-dispatch-facts"><div><dt>Facção destinatária</dt><dd>'+esc(order.name||'Não informada')+'</dd></div><div><dt>Versão para conferência</dt><dd>Versão '+esc(order.revision||1)+'</dd></div><div><dt>Prazo combinado</dt><dd>'+esc(date(order.due_on))+'</dd></div></dl>'+
      '<div class="fw-dispatch-metrics">'+[['Referências',order.lines.length],['Peças do pedido',total],['Recebidas na GAO',received],['Falta receber',pending]].map(([label,value])=>'<div><span>'+label+'</span><strong>'+format(value)+'</strong></div>').join('')+'</div>'+action+
      '<div class="fw-dispatch-table-head"><h4>Peças deste pedido</h4><label class="fw-dispatch-search">Buscar peça ou referência<input type="search" data-inbox-search placeholder="Ex.: calça, lençol ou 2579"></label><span data-dispatch-visible role="status">'+order.lines.length+' de '+order.lines.length+' referências</span></div>'+
      '<div class="fw-dispatch-table-wrap" role="region" aria-label="Peças do pedido '+esc(order.number)+'" tabindex="0"><table><thead><tr><th scope="col">Referência</th><th scope="col">Peça</th><th scope="col">Pedido</th><th scope="col">Recebido</th><th scope="col">Falta receber</th></tr></thead><tbody>'+order.lines.map(line=>'<tr data-dispatch-line data-search="'+esc((line.reference+' '+line.name).toLocaleLowerCase('pt-BR'))+'"><td>'+esc(line.reference)+'</td><td><strong>'+esc(line.name)+'</strong></td><td>'+format(line.quantity)+'</td><td>'+format(line.delivered)+'</td><td><strong>'+format(Math.max(0,Number(line.quantity||0)-Number(line.delivered||0)))+'</strong></td></tr>').join('')+'</tbody></table><p data-dispatch-no-match hidden>Nenhuma peça encontrada para essa busca.</p></div><p class="fw-dispatch-table-note">Quantidades em peças. “Recebido” considera as peças aceitas na GAO. A busca não altera os totais do pedido.</p>'+
      dispatchHistoryMarkup(order)+'</article>';
  }).join('');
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
      '<p data-dispatch-notice role="status" aria-live="polite"></p><div data-dispatch-content></div>';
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
    const notice=dialog.querySelector('[data-dispatch-notice]');
    const controls=[...dialog.querySelectorAll('button,input,textarea')].filter(control=>!control.disabled);
    controls.forEach(control=>{control.disabled=true;});
    notice.textContent='Salvando… aguarde a confirmação.';
    notice.setAttribute('role','status');
    try{await action(notice);}catch(error){notice.setAttribute('role','alert');notice.textContent=error.message;}
    finally{delete dialog.dataset.saving;controls.forEach(control=>{control.disabled=false;});}
  }

  async function submitOrder(dialog, form, fields, original) {
    const refs=fields.getAll('reference');
    const current=demand();
    if(!current||current.scenario!==original.scenario||current.asOf!==original.asOf) {
      throw Error('A visão ou a posição do Mapa mudou. Reabra a lista antes de enviar.');
    }
    const selection=resolveDispatchSelection(refs,ref=>fields.get('quantity-'+ref),choices(current));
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
    const result=await rpc('fabric_faction_dispatch_send',{...args,p_key:form.dataset.key});
    if(!result?.order_id)throw Error('O Portal não confirmou o registro. Confira os pedidos enviados antes de tentar novamente.');
    const content=dialog.querySelector('[data-dispatch-content]');
    const sheet=content.querySelector('style');
    content.innerHTML=dispatchReceiptMarkup(result,selection,args.p_email,args.p_due);
    if(sheet)content.prepend(sheet);
    dialog.querySelector('[data-dispatch-notice]').textContent='';
    content.querySelector('[data-dispatch-done]').onclick=()=>dialog.close();
    content.querySelector('[data-dispatch-follow]').onclick=()=>{dialog.close();return track();};
    content.querySelector('[data-dispatch-done]').focus();
    try{
      await refresh();
      const order=state.orders.find(order=>order.id===result.order_id);
      if(order?.order_number)content.querySelector('[data-dispatch-protocol]').textContent='Pedido nº '+order.order_number;
    }catch{content.querySelector('[data-dispatch-refresh-note]').textContent='O envio foi confirmado. Atualize o Mapa para conferir o saldo.';}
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
      .fw-dispatch-toolbar {display:flex;gap:8px;align-items:center;flex-wrap:wrap}
      .fw-dispatch-adjustment {display:block;color:#815000;margin-top:4px;overflow-wrap:anywhere}
      .fw-dispatch-success {margin:0 18px 18px;padding:20px;background:#eaf8ee;border:1px solid #97cda5;border-radius:12px;color:#164b2c;overflow-wrap:anywhere}
      .fw-dispatch-success h3 {margin:0 0 10px;font-size:1.35rem}
      .fw-dispatch-success .fw-dispatch-footer {margin-top:18px}
      .fw-dispatch-form small {overflow-wrap:anywhere}
      [data-dispatch-notice][role="alert"] {margin:0 18px 12px;padding:10px;background:#fff1ee;color:#9b2525;border:1px solid #e9b7af;border-radius:8px}
      .fw-dispatch-footer {display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px}
      @media(max-width:520px) {
        .fw-dispatch-form {padding:0 10px 12px}
        .fw-dispatch-fields {grid-template-columns:1fr}
        .fw-dispatch-row {gap:8px;grid-template-columns:minmax(0,1fr) minmax(5.5rem,28%)}
      }
    </style>
    <form class="fw-dispatch-form">
      <div class="fw-dispatch-fields">
        <label>E-mail de acesso da facção<input name="email" type="email" maxlength="254" placeholder="Login da facção no Portal" aria-describedby="fw-dispatch-recipient-help" required></label>
        <label>Prazo de entrega<input name="due" type="date" min="${today}" required></label>
      </div>
      <small id="fw-dispatch-recipient-help">Use o e-mail da conta da facção no Portal. O pedido ficará em <strong>Pedidos recebidos</strong> dessa conta; este campo não dispara e-mail.</small>
      <small data-dispatch-ready><strong>${original.scenario==='projection'?'Projeção com movimentações':'Compra pela posição atual'}</strong> ·
        ${data.length} referências · ${data.filter(row=>!row.reason).length} prontas para envio.</small>
      <label>Buscar referência ou peça <input type="search" data-dispatch-search></label>
      <div class="fw-dispatch-toolbar"><button type="button" data-dispatch-select-all>Selecionar todas as prontas</button><button type="button" data-dispatch-clear>Limpar seleção</button></div>
      <small data-dispatch-limit hidden>Até 100 referências por pedido. Refine a busca ou reduza a seleção.</small>
      <small>Editar a quantidade marca a referência. A sugestão do Mapa pode ser aumentada ou reduzida; pendências continuam bloqueadas.</small>
      <div class="fw-dispatch-list"></div>
      <div class="fw-dispatch-footer"><output data-dispatch-total aria-live="polite"></output>
        <button type="submit">Confirmar envio à facção</button></div>
    </form>`;
    const form=content.querySelector('form');
    const format=new Intl.NumberFormat('pt-BR');
    const submit=form.querySelector('[type=submit]');
    let boxes=[],availableRows=[],stale=false;
    const list=form.querySelector('.fw-dispatch-list');
    const search=form.querySelector('[data-dispatch-search]');
    const filter=()=>{
      const matching=new Set(matchingDispatchReferences(availableRows,search.value));
      for(const row of list.querySelectorAll('[data-dispatch-row]')){
        const box=row.querySelector('[name=reference]');
        row.hidden=!box.checked&&!matching.has(box.value);
      }
      summary();
    };
    const summary=()=>{
      const selected=boxes.filter(box=>box.checked);
      let total=0,extra=0,invalid=false;
      for(const box of boxes){
        const input=form.elements.namedItem('quantity-'+box.value);if(!input)continue;
        const quantity=input.valueAsNumber,row=availableRows.find(row=>row.reference===box.value);
        const valid=Number.isSafeInteger(quantity)&&quantity>=1&&quantity<=MAX_DISPATCH_QUANTITY;
        input.required=box.checked;
        input.min=box.checked?'1':'';input.max=box.checked?String(MAX_DISPATCH_QUANTITY):'';input.step=box.checked?'1':'any';
        if(!box.checked&&input.validity.badInput)input.value='';
        const note=input.closest('[data-dispatch-row]').querySelector('[data-dispatch-adjustment]');
        note.textContent=!valid&&box.checked?'Informe de 1 a 100.000 peças inteiras.':valid&&quantity>row.max?'+'+format.format(quantity-row.max)+' pç acima da sugestão do Mapa.':'';
        if(box.checked){invalid ||= !valid;if(valid){total+=quantity;extra+=Math.max(0,quantity-row.max);}}
      }
      const matching=new Set(matchingDispatchReferences(availableRows,search.value));
      const eligible=boxes.filter(box=>!box.disabled&&matching.has(box.value));
      const combined=new Set([...selected,...eligible].map(box=>box.value));
      const all=form.querySelector('[data-dispatch-select-all]');
      all.textContent=(search.value.trim()?'Selecionar prontas da busca':'Selecionar todas as prontas')+' ('+eligible.length+')';
      all.disabled=stale||!eligible.length||combined.size>MAX_DISPATCH_REFERENCES;
      all.title=combined.size>MAX_DISPATCH_REFERENCES?'Até 100 referências por pedido. Refine a busca.':'';
      form.querySelector('[data-dispatch-limit]').hidden=combined.size<=MAX_DISPATCH_REFERENCES;
      form.querySelector('[data-dispatch-clear]').disabled=stale||!selected.length;
      form.querySelector('[data-dispatch-total]').textContent=format.format(selected.length)+(selected.length===1?' selecionada · ':' selecionadas · ')+format.format(total)+' pç'+
        (extra?' · +'+format.format(extra)+' pç sobre a sugestão':'')+(invalid?' · confira as quantidades':'')+(selected.length>100?' · limite de 100 referências':'');
      submit.disabled=stale||invalid||!selected.length||selected.length>MAX_DISPATCH_REFERENCES;
    };
    const renderRows=()=>{
      const currentMap=demand();
      if(!currentMap||currentMap.scenario!==original.scenario||currentMap.asOf!==original.asOf){
        stale=true;
        summary();
        form.querySelector('[data-dispatch-ready]').textContent='A visão ou a posição do Mapa mudou. Reabra a lista antes de enviar.';
        return;
      }
      const saved=new Map(boxes.map(box=>[box.value,{checked:box.checked,
        quantity:form.elements.namedItem('quantity-'+box.value)?.value}]));
      const scroll=list.scrollTop;
      const rows=choices(currentMap);
      availableRows=rows;
      list.innerHTML=rows.map(row=>{
        const previous=saved.get(row.reference);
        const checked=!row.reason&&(previous?previous.checked:!boxes.length&&row.reference===selected);
        const quantity=previous?.quantity??row.max;
        const options=typeof editRecipe==='function'?dispatchRecipeOptions(row,state):[];
        return `<div class="fw-dispatch-row" data-dispatch-row>
          <label class="fw-dispatch-choice"><input type="checkbox" name="reference" value="${esc(row.reference)}" ${row.reason?'disabled':checked?'checked':''}>
            <span><strong>${esc(row.reference)} · ${esc(row.name)}</strong><small>Sugestão do Mapa: ${esc(row.max)} pç</small></span>
          </label>
          ${row.reason?`<div class="fw-dispatch-pending"><small>${esc(row.reason)}</small>${options.map(option=>
            `<button type="button" data-dispatch-recipe-ref="${esc(row.reference)}" data-dispatch-recipe-id="${esc(option.id)}">${esc(option.label)}</button>`).join('')}</div>`:
            `<label>Enviar (pç)<input type="number" name="quantity-${esc(row.reference)}" value="${esc(quantity)}" min="1" max="${MAX_DISPATCH_QUANTITY}" step="1" aria-label="Quantidade ${esc(row.reference)}" ${checked?'required':''}><small data-dispatch-adjustment></small></label>`}
        </div>`;
      }).join('');
      boxes=[...list.querySelectorAll('[name=reference]')];
      for(const box of boxes)box.onchange=()=>{
        filter();
      };
      for(const button of list.querySelectorAll('[data-dispatch-recipe-ref]'))button.onclick=()=>{
        const row=rows.find(row=>row.reference===button.dataset.dispatchRecipeRef);
        editRecipe(row.reference,button.dataset.dispatchRecipeId||null,button,{
          productName:row.name,allowStatus:true,
          onSaved:()=>{
            if(!dialog.isConnected)return;
            dialog.querySelector('[data-dispatch-notice]').textContent='Ficha salva. Confira a referência e selecione a quantidade para enviar.';
            renderRows();
          }
        });
      };
      form.querySelector('[data-dispatch-ready]').textContent=(original.scenario==='projection'?'Projeção com movimentações':'Compra pela posição atual')+
        ' · '+rows.length+' referências · '+rows.filter(row=>!row.reason).length+' prontas para envio.';
      summary();filter();list.scrollTop=scroll;
    };
    form.onchange=summary;
    form.oninput=event=>{
      if(event.target.name?.startsWith('quantity-')){
        const box=boxes.find(box=>box.value===event.target.name.slice(9));
        if(box&&!box.disabled)box.checked=true;
        filter();
      }else summary();
    };
    form.querySelector('[data-dispatch-select-all]').onclick=()=>{
      const matching=new Set(matchingDispatchReferences(availableRows,search.value));
      for(const box of boxes)if(!box.disabled&&matching.has(box.value))box.checked=true;
      filter();
    };
    form.querySelector('[data-dispatch-clear]').onclick=()=>{boxes.forEach(box=>box.checked=false);filter();};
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
        if(!values.get('note').trim()){dialog.querySelector('[data-dispatch-notice]').textContent='Informe a decisão da GAO.';return;}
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
