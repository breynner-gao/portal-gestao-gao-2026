import {filteredPurchaseRows,purchaseCategories} from './linen-consolidated-purchase-v1.mjs?v=7';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function bulkIdealValue(value){
  const number=Number(String(value??'').trim().replace(',','.'));
  if(!Number.isFinite(number)||number<.1||number>99||Math.abs(number*10-Math.round(number*10))>1e-8)
    throw Error('Informe uma meta de 0,1 a 99 trocas, com no máximo uma casa decimal.');
  return number;
}

export function idealBulkPayload(rows,selected,value,organizationId){
  const ideal=bulkIdealValue(value),keys=[...new Set([...selected].map(String))];
  if(!organizationId)throw Error('Organização não identificada. Entre novamente no Portal.');
  if(!keys.length)throw Error('Selecione pelo menos uma peça.');
  const available=new Set(rows.map(row=>String(row.product)));
  if(keys.some(key=>!key.trim()||!available.has(key)))throw Error('A base de peças mudou. Confira a seleção antes de aplicar a meta.');
  return keys.map(key=>({organization_id:organizationId,product_key:'ID:'+key,ideal}));
}

export async function saveIdealBulk({payload,url,key,token,fetchImpl=fetch}){
  const response=await fetchImpl(url+'/rest/v1/linen_ideal_references?on_conflict=organization_id,product_key',{
    method:'POST',headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json',Prefer:'resolution=merge-duplicates,return=representation'},
    body:JSON.stringify(payload)
  });
  if(!response.ok)throw Error(response.status===401||response.status===403?'Seu perfil não pode salvar metas de trocas.':'Não foi possível confirmar a gravação das metas. Atualize a página antes de tentar novamente.');
  const saved=await response.json().catch(()=>null);
  const byKey=new Map((Array.isArray(saved)?saved:[]).map(row=>[row.product_key,row]));
  if(!Array.isArray(saved)||saved.length!==payload.length||byKey.size!==payload.length||payload.some(row=>{
    const actual=byKey.get(row.product_key);
    return actual?.organization_id!==row.organization_id||Number(actual?.ideal)!==row.ideal;
  }))throw Error('Não foi possível conferir todas as metas gravadas. Atualize a página para consultar o resultado.');
  return new Map(payload.map(row=>[row.product_key,row.ideal]));
}

export function mapToolsMarkup(rows,{category='',selected=new Set(),value='',busy=false,canEdit=false}={}){
  return `<div data-linen-map-controls class="lr150-map-tools">
    <label>Categoria<select data-linen-map-category aria-label="Filtrar categoria" ${busy?'disabled':''}>
      <option value="">Todas as categorias</option>${purchaseCategories(rows).map(name=>`<option value="${esc(name)}" ${name===category?'selected':''}>${esc(name)}</option>`).join('')}
    </select></label>
    ${canEdit?`<div class="lr150-map-pick"><label><input type="checkbox" data-linen-map-all ${busy?'disabled':''}> Selecionar visíveis</label><button type="button" data-linen-map-clear ${busy||!selected.size?'disabled':''}>Limpar seleção</button><output data-linen-map-count aria-live="polite"></output></div>
    <form data-linen-map-ideal><label>Nova meta de trocas<input data-linen-map-ideal-value type="number" min="0.1" max="99" step="0.1" value="${esc(value)}" placeholder="Ex.: 8" required ${busy?'disabled':''}></label>
      <button type="submit" ${busy||!selected.size?'disabled':''}>${busy?'Salvando metas…':'Aplicar às selecionadas'}</button></form>`:''}
  </div>`;
}

// Updating selection changes checkboxes and counters only; it does not redraw the stock cards.
export function bindMapTools(root,{rows,filter='all',search='',category='',selected,value='',busy=false,onCategory,onValue,onSave}){
  if(!root?.querySelector('[data-linen-map-controls]'))return;
  const categoryInput=root.querySelector('[data-linen-map-category]');
  categoryInput.onchange=()=>onCategory(categoryInput.value);
  const all=root.querySelector('[data-linen-map-all]');if(!all)return;
  const visible=filteredPurchaseRows(rows,filter,search,category).map(row=>String(row.product));
  const visibleSet=new Set(visible),form=root.querySelector('[data-linen-map-ideal]'),input=form.querySelector('input');
  const clear=root.querySelector('[data-linen-map-clear]');
  const update=()=>{
    const checked=visible.filter(key=>selected.has(key)).length;
    all.checked=visible.length>0&&checked===visible.length;all.indeterminate=checked>0&&checked<visible.length;all.disabled=busy||!visible.length;
    clear.disabled=busy||!selected.size;
    const hidden=[...selected].filter(key=>!visibleSet.has(key)).length;
    root.querySelector('[data-linen-map-count]').textContent=selected.size+' '+(selected.size===1?'peça selecionada':'peças selecionadas')+(hidden?' · '+hidden+' fora do filtro':'');
    let valid=true;try{bulkIdealValue(input.value);}catch{valid=false;}
    const button=form.querySelector('button');button.disabled=busy||!selected.size||!valid;
    button.textContent=busy?'Salvando metas…':'Aplicar a '+selected.size+' '+(selected.size===1?'peça':'peças');
    for(const box of root.querySelectorAll('[data-linen-map-select]')){box.checked=selected.has(box.dataset.linenMapSelect);box.disabled=busy;}
  };
  for(const box of root.querySelectorAll('[data-linen-map-select]'))box.onchange=()=>{
    if(busy)return;
    if(box.checked)selected.add(box.dataset.linenMapSelect);else selected.delete(box.dataset.linenMapSelect);
    update();
  };
  all.onchange=()=>{if(busy)return;for(const key of visible){if(all.checked)selected.add(key);else selected.delete(key);}update();};
  clear.onclick=()=>{if(busy)return;selected.clear();update();};
  input.oninput=()=>{onValue(input.value);update();};
  form.onsubmit=event=>{event.preventDefault();if(!busy&&selected.size&&form.reportValidity())return onSave(input.value);};
  update();
}
