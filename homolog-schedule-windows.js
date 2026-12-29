/* Programação R2 — exclusivo da homologação aotvwmuddqkqrvadngsn. */
(() => {
 'use strict';
 const endpoint='https://aotvwmuddqkqrvadngsn.supabase.co/rest/v1/rpc/';
 const key='sb_publishable_ItinV-uY40ibPEegIcfotw_laEMvH-F';
 const days=['Domingo','Segunda-feira','Terça-feira','Quarta-feira','Quinta-feira','Sexta-feira','Sábado'];
 const shifts=[['MANHA','Manhã · 03:00–12:00'],['TARDE','Tarde · 12:01–17:00'],['NOITE','Noite · 17:01–22:00']];
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const clock=v=>v?.slice(0,5)||'';
 let data={rows:[],clients:[],sectors:[],products:[],items:[]},client='',onlyPending=false,showInactive=false,showAll=false,kindFilter='',busy=false,lastPath='',timer,request=0,dailyPath='';
 async function rpc(name,body={}) {
  const session=window.GAO_AUTH_SESSION||await window.GAO_AUTH_READY;
  if(!session?.access_token)throw Error('Entre na homologação.');
  const res=await fetch(endpoint+name,{method:'POST',headers:{apikey:key,Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
  const result=await res.json();if(!res.ok)throw Error(result.message||'Não foi possível concluir.');return result;
 }
 function valid(start,end,shift) {const band={MANHA:['03:00','12:00'],TARDE:['12:01','17:00'],NOITE:['17:01','22:00']}[shift];return !!(start&&end&&end>start&&band&&start>=band[0]&&end<=band[1]);}
 function shiftOptions(value){return shifts.map(([v,l])=>`<option value="${v}" ${value===v?'selected':''}>${l}</option>`).join('');}
 function clientCounts(c){const sectors=data.sectors.filter(s=>s.client_id===c.id);return {...c,sectors:sectors.filter(s=>s.active).length,count:data.rows.filter(r=>r.client_id===c.id).length};}
 function orderedClients(){return data.clients.map(clientCounts).filter(c=>c.active||c.count).sort((a,b)=>(b.count>0)-(a.count>0)||a.name.localeCompare(b.name,'pt-BR'));}
 function itemsFor(id){return data.items.filter(i=>i.schedule_id===id);}
 function itemLabel(id){return itemsFor(id).map(i=>`${data.products.find(p=>p.id===i.product_id)?.name||'Produto'}: ${Number(i.quantity).toLocaleString('pt-BR')} un.`).join(' · ')||'Sem itens previstos';}
 function message(text,error=false){const el=document.querySelector('#homolog-window-editor [data-message]');if(el){el.textContent=text;el.classList.toggle('hw-error',error);}}
 function render(){
  const host=document.getElementById('homolog-window-editor');if(!host)return;
  const clients=orderedClients(),visibleClients=clients.filter(c=>showAll||c.count||c.id===client);
  const rows=data.rows.filter(r=>(!client||r.client_id===client)&&(showInactive||r.active)&&(!onlyPending||r.timing_pending)&&(!kindFilter||kindFilter===r.kind));
  const count=data.rows.filter(r=>r.timing_pending&&r.active).length;
  host.innerHTML=`<div class="hw-heading"><div><p class="hw-eyebrow">PLANEJAMENTO OPERACIONAL</p><h1>Programação de entregas e coletas</h1><p>Organize dias, janelas e quantidades previstas por cliente e setor.</p></div><div class="hw-actions"><button type="button" data-refresh>Atualizar</button>${data.canEdit?'<button class="hw-primary" type="button" data-new>+ Nova programação</button>':''}</div></div>
   <p data-message role="status" aria-live="polite"></p>
   <section aria-labelledby="hw-clients-title"><div class="hw-heading"><h2 id="hw-clients-title">Programações por cliente</h2><button type="button" data-all>${showAll?'Mostrar com programação':'Ver todos'}</button></div><div class="hw-client-grid">${visibleClients.map(c=>`<button type="button" class="hw-client ${client===c.id?'hw-selected':''}" data-client="${esc(c.id)}" aria-pressed="${client===c.id}"><span><b>${esc(c.code||'')}</b><strong>${esc(c.name)}</strong></span><small>${c.sectors} setores · ${c.count} programações</small></button>`).join('')||'<p>Nenhum cliente com programação. Use Ver todos ou Nova programação.</p>'}</div></section>
   <section aria-labelledby="hw-schedules-title"><div class="hw-heading"><h2 id="hw-schedules-title">Programações cadastradas</h2>${client?'<button type="button" data-clear-client>Todos os clientes</button>':''}</div>
   <div class="hw-filters"><label>Tipo<select data-kind><option value="">Entrega e coleta</option><option value="entrega" ${kindFilter==='entrega'?'selected':''}>Entrega</option><option value="coleta" ${kindFilter==='coleta'?'selected':''}>Coleta</option></select></label><label class="hw-check"><input type="checkbox" data-pending ${onlyPending?'checked':''}> Só horários pendentes (${count})</label><label class="hw-check"><input type="checkbox" data-inactive ${showInactive?'checked':''}> Mostrar inativas</label><span>${rows.length} programações</span></div>
   <div class="hw-list">${rows.map(r=>`<article class="hw-window" data-id="${r.id}" data-kind="${r.kind}"><div class="hw-heading"><div><h3>${esc(r.client)} · ${esc(r.sector)}</h3><p>${days[r.weekday]} · ${r.kind==='entrega'?'Entrega':'Coleta'} · <strong class="${r.timing_pending?'hw-pending':'hw-ok'}">${r.active?(r.timing_pending?'Horário pendente':'Ativa'):'Inativa'}</strong></p></div>${data.canEdit?'<button type="button" data-edit>Editar dias e itens</button>':''}</div>${r.kind==='entrega'?`<p class="hw-items">${esc(itemLabel(r.id))}</p>`:''}${r.timing_pending_reason?`<p class="hw-pending">${esc(r.timing_pending_reason)}</p>`:''}
   <form class="hw-window-line"><label>Início<input name="start" type="time" required value="${clock(r.start_time)}"></label><label>Fim<input name="end" type="time" required value="${clock(r.end_time)}"></label><label>Turno<select name="shift">${shiftOptions(r.shift)}</select></label><label class="hw-check"><input type="checkbox" name="active" ${r.active?'checked':''}> Ativa</label><div class="hw-actions"><button type="submit">Salvar</button>${r.active?'<button type="button" data-deactivate>Desativar sem apagar</button>':''}</div></form></article>`).join('')||'<p class="hw-empty">Nenhuma programação neste filtro.</p>'}</div></section>`;
  host.querySelector('[data-refresh]').onclick=()=>load(true);
  host.querySelector('[data-new]')?.addEventListener('click',()=>edit());
  host.querySelector('[data-all]').onclick=()=>{showAll=!showAll;render();};
  host.querySelector('[data-clear-client]')?.addEventListener('click',()=>{client='';render();});
  host.querySelectorAll('[data-client]').forEach(b=>b.onclick=()=>{client=client===b.dataset.client?'':b.dataset.client;render();});
  host.querySelector('[data-kind]').onchange=e=>{kindFilter=e.target.value;render();};
  host.querySelector('[data-pending]').onchange=e=>{onlyPending=e.target.checked;render();};
  host.querySelector('[data-inactive]').onchange=e=>{showInactive=e.target.checked;render();};
  host.querySelectorAll('.hw-window').forEach(card=>{
   const row=data.rows.find(r=>r.id===card.dataset.id&&r.kind===card.dataset.kind),form=card.querySelector('form');
   card.querySelector('[data-edit]')?.addEventListener('click',()=>edit(row));
   form.elements.end.oninput=()=>form.elements.end.setCustomValidity('');
   form.onsubmit=e=>{e.preventDefault();saveWindow(row,form,false);};
   card.querySelector('[data-deactivate]')?.addEventListener('click',()=>saveWindow(row,form,true));
  });
 }
 async function saveWindow(row,form,deactivate){
  const a=deactivate?clock(row.start_time):form.elements.start.value,b=deactivate?clock(row.end_time):form.elements.end.value,shift=deactivate?row.shift:form.elements.shift.value;
  if(!deactivate&&!valid(a,b,shift)){form.elements.end.setCustomValidity('Informe fim maior que início, dentro do turno.');form.reportValidity();return;}
  form.querySelectorAll('button').forEach(x=>x.disabled=true);
  try{await rpc(deactivate?'homolog_deactivate_programming':'homolog_save_window',deactivate?{p_id:row.id,p_kind:row.kind,p_expected_updated_at:row.updated_at}:{p_id:row.id,p_kind:row.kind,p_start:a||null,p_end:b||null,p_shift:shift,p_active:form.elements.active.checked,p_expected_updated_at:row.updated_at});await load(true);message(deactivate?'Programação desativada, com histórico preservado.':'Janela salva. Alteração registrada na auditoria.');}
  catch(e){message(e.message,true);form.querySelectorAll('button').forEach(x=>x.disabled=false);}
 }
 function edit(row){
  if(!data.canEdit)return;
  const dialog=document.createElement('dialog');dialog.className='hw-dialog';
  const activeClients=data.clients.filter(c=>c.active||c.id===row?.client_id);
  dialog.innerHTML=`<form method="dialog" class="hw-edit-form"><div class="hw-heading"><h2>${row?'Editar programação':'Nova programação'}</h2><button type="button" data-close aria-label="Fechar">✕</button></div><p>Novas programações entram na rotina a partir do dia seguinte.</p>${row?'<p>A linha atual será atualizada; dias adicionais criam programações com os mesmos itens.</p>':''}<div class="hw-edit-grid"><label>Cliente<select name="client_id" required ${row?'disabled':''}><option value="">Selecione</option>${activeClients.map(c=>`<option value="${c.id}" ${c.id===(row?.client_id||client)?'selected':''}>${esc(c.code||'')} · ${esc(c.name)}</option>`).join('')}</select></label><label>Setor<select name="sector_id" required ${row?'disabled':''}></select></label><label>Tipo<select name="kind" ${row?'disabled':''}><option value="entrega" ${row?.kind==='entrega'?'selected':''}>Entrega</option><option value="coleta" ${row?.kind==='coleta'?'selected':''}>Coleta</option></select></label><label>Turno<select name="shift">${shiftOptions(row?.shift||'MANHA')}</select></label><label>Início<input type="time" name="start" required value="${clock(row?.start_time)}"></label><label>Fim<input type="time" name="end" required value="${clock(row?.end_time)}"></label></div><fieldset class="hw-days"><legend>Dias da semana</legend>${days.map((d,i)=>`<label class="hw-check"><input type="checkbox" name="weekday" value="${i}" ${row?row.weekday===i?'checked':'':i>=1&&i<=5?'checked':''}>${d}</label>`).join('')}</fieldset><label class="hw-check"><input type="checkbox" name="active" ${row?.active===false?'':'checked'}> Ativa</label><section data-item-section><h3>Itens e quantidades previstas</h3><div data-items></div><button type="button" data-add>+ Adicionar item</button></section><p data-error role="alert"></p><div class="hw-modal-actions"><button type="button" data-close>Cancelar</button><button type="submit" class="hw-primary">Salvar programação</button></div></form>`;
  document.body.append(dialog);const form=dialog.querySelector('form'),items=dialog.querySelector('[data-items]');
  const close=()=>{dialog.close();dialog.remove();};dialog.querySelectorAll('[data-close]').forEach(b=>b.onclick=close);dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
  function fillSectors(){const selected=form.elements.client_id.value;const options=data.sectors.filter(s=>s.client_id===selected&&(s.active||s.id===row?.sector_id));form.elements.sector_id.innerHTML='<option value="">Selecione o setor</option>'+options.map(s=>`<option value="${s.id}" ${s.id===row?.sector_id?'selected':''}>${esc(s.name)}${s.unit_name?' · '+esc(s.unit_name):''}</option>`).join('');}
  form.elements.client_id.onchange=fillSectors;fillSectors();
  const syncItems=()=>{dialog.querySelector('[data-item-section]').hidden=form.elements.kind.value!=='entrega';items.querySelectorAll('select,input').forEach(e=>e.required=form.elements.kind.value==='entrega');};
  function addItem(item={}){const div=document.createElement('div');div.className='hw-item-row';div.innerHTML=`<label>Produto<select name="product_id" required><option value="">Selecione</option>${data.products.filter(p=>p.active||p.id===item.product_id).map(p=>`<option value="${p.id}" ${p.id===item.product_id?'selected':''}>${esc(p.code||'')} · ${esc(p.name)}</option>`).join('')}</select></label><label>Quantidade<input name="quantity" type="number" min="1" max="2147483647" step="1" required value="${item.quantity||''}"></label><button type="button" aria-label="Remover item">Remover</button>`;div.querySelector('button').onclick=()=>div.remove();items.append(div);syncItems();}
  (row?itemsFor(row.id):[{}]).forEach(addItem);dialog.querySelector('[data-add]').onclick=()=>addItem();form.elements.kind.onchange=syncItems;syncItems();
  form.onsubmit=async e=>{e.preventDefault();const error=dialog.querySelector('[data-error]');error.textContent='';
   const weekdays=[...form.querySelectorAll('[name=weekday]:checked')].map(x=>Number(x.value));
   if(!weekdays.length){error.textContent='Selecione pelo menos um dia.';return;}
   if(!valid(form.elements.start.value,form.elements.end.value,form.elements.shift.value)){error.textContent='O fim deve ser maior que o início, dentro do turno selecionado.';return;}
   const selectedItems=[...items.children].map(el=>({product_id:el.querySelector('select').value,quantity:Number(el.querySelector('input').value)}));
   if(form.elements.kind.value==='entrega'&&(!selectedItems.length||selectedItems.some(i=>!i.product_id||!Number.isInteger(i.quantity)||i.quantity<=0)||new Set(selectedItems.map(i=>i.product_id)).size!==selectedItems.length)){error.textContent='Informe produtos sem repetição e quantidades inteiras positivas.';return;}
   const payload={id:row?.id||null,expected_updated_at:row?.updated_at||null,client_id:form.elements.client_id.value,sector_id:form.elements.sector_id.value,kind:form.elements.kind.value,shift:form.elements.shift.value,start:form.elements.start.value,end:form.elements.end.value,active:form.elements.active.checked,weekdays,items:form.elements.kind.value==='entrega'?selectedItems:[]};
   form.querySelectorAll('button').forEach(b=>b.disabled=true);
   try{const result=await rpc('homolog_save_programming',{p_data:payload});client=payload.client_id;onlyPending=false;showInactive=!payload.active;close();await load(true);message(`${result.count} programação(ões) salva(s). Novas linhas entram na rotina no dia seguinte. Auditoria registrada.`);}
   catch(err){error.textContent=err.message;form.querySelectorAll('button').forEach(b=>b.disabled=false);}
  };
  dialog.showModal();
 }
 async function load(force=false){
  const program=location.pathname==='/rouparia/contratos';if(!program)return;
  const parent=document.querySelector('main.gao-main')||document.querySelector('main');if(!parent||busy)return;
  let host=document.getElementById('homolog-window-editor');if(!host){host=document.createElement('section');host.id='homolog-window-editor';host.className='hw-panel';parent.prepend(host);host.innerHTML='<h1>Programação de entregas e coletas</h1><p role="status">Carregando programações…</p>';}
  if(!force&&host.dataset.loaded)return;
  busy=true;const version=++request;
  try{const result=await rpc('homolog_programming_catalog');if(location.pathname!=='/rouparia/contratos'||version!==request)return;data=result;host.dataset.loaded='1';render();}
  catch(e){if(location.pathname==='/rouparia/contratos'){host.dataset.loaded='error';host.innerHTML='<h1>Programação de entregas e coletas</h1><p role="alert">'+esc(e.message)+'</p><button type="button">Tentar novamente</button>';host.querySelector('button').onclick=()=>load(true);}}
  finally{busy=false;}
 }
 async function dailyRoutes(){
  const path=location.pathname;if(!path.startsWith('/rouparia')||path==='/rouparia/contratos'||dailyPath===path)return;
  const parent=document.querySelector('main.gao-main')||document.querySelector('main');if(!parent)return;dailyPath=path;
  try{const access=await rpc('homolog_schedule_windows');if(!access.canGenerate||location.pathname!==path)return;
   const box=document.createElement('section');box.id='homolog-daily-routes';box.className='hw-panel';box.innerHTML='<strong>Rotas do dia · homologação</strong><button type="button">Gerar rotas do dia</button><span role="status"></span>';parent.prepend(box);
   box.querySelector('button').onclick=async e=>{e.target.disabled=true;try{const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());const r=await rpc('homolog_generate_routes',{p_date:date});box.querySelector('span').textContent=`Pronto: ${r.deliveries} entregas e ${r.collections} coletas criadas. Rotas existentes preservadas.`;document.querySelector('#v622-refresh')?.click();}catch(err){box.querySelector('span').textContent=err.message;}finally{e.target.disabled=false;}};
  }catch(e){console.warn('[Programação] Geração manual indisponível',e.message);}
 }
 const style=document.createElement('style');style.id='homolog-programming-r2';style.textContent=`
 main.gao-main:has(>#homolog-window-editor)>:not(#homolog-window-editor){display:none!important}
 .gao-body>#homolog-window-editor,.gao-body>#homolog-daily-routes{display:none!important}
 .hw-panel{padding:clamp(16px,2vw,28px);border:1px solid #385164;border-radius:16px;background:#142634;color:#edf5fb;min-width:0}
 #homolog-daily-routes{display:flex;flex-wrap:wrap;align-items:center;gap:14px;margin-bottom:16px}
 .hw-panel h1,.hw-panel h2,.hw-panel h3,.hw-dialog h2,.hw-dialog h3{color:#f1f7fc!important;margin:0 0 8px!important}
 .hw-panel h1{font-size:clamp(23px,2vw,32px)}.hw-panel h2{font-size:20px}.hw-panel h3{font-size:16px}
 .hw-panel p{margin:5px 0 12px}.hw-panel .hw-eyebrow{color:#8bbde1;letter-spacing:.12em;font-size:11px;font-weight:800}
 .hw-heading{display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap;margin-bottom:12px}
 .hw-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.hw-panel>section{margin-top:28px}
 .hw-panel button,.hw-dialog button{border:1px solid #526e83;border-radius:9px;background:#233d50;color:#eef6fc;padding:9px 13px;font-family:inherit;font-weight:600;cursor:pointer}
 .hw-panel button:hover,.hw-dialog button:hover{background:#30556e}.hw-panel button:focus-visible,.hw-dialog button:focus-visible{outline:3px solid #79c5ff;outline-offset:2px}
 .hw-panel .hw-primary,.hw-dialog .hw-primary{background:#227eb6;border-color:#429cd0;color:#fff}
 .hw-panel label,.hw-dialog label{display:flex;flex-direction:column;gap:5px;color:#cedfea;font-size:13px;font-weight:600;min-width:0}
 .hw-panel input,.hw-panel select,.hw-dialog input,.hw-dialog select{background:#10202d!important;color:#f0f6fc!important;border:1px solid #567084!important;border-radius:7px;padding:8px;min-width:0;color-scheme:dark;max-width:100%}
 .hw-panel input[type=checkbox],.hw-dialog input[type=checkbox]{width:17px;height:17px;accent-color:#4aa7df;flex:none;margin:0}
 .hw-panel .hw-check,.hw-dialog .hw-check{display:flex;flex-direction:row;align-items:center;gap:7px}
 .hw-client-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,245px),1fr));gap:10px}
 .hw-panel .hw-client{display:grid;gap:10px;padding:16px;text-align:left;background:#1c3446;font-style:normal}
 .hw-client>span{display:flex;align-items:baseline;gap:10px}.hw-client b{color:#82c7f2;flex:none}.hw-client strong{font-size:14px;line-height:1.5}.hw-client small{color:#b4cbdc;font-style:normal;font-size:12px;display:block}
 .hw-panel .hw-selected{border-color:#65b6ed;box-shadow:inset 0 0 0 1px #65b6ed;background:#24465c}
 .hw-filters{display:flex;align-items:center;gap:20px;flex-wrap:wrap;padding:14px;background:#1b3243;border-radius:10px;margin-bottom:16px}
 .hw-list{display:grid;gap:12px;max-height:none;overflow:visible}
 .hw-window{padding:16px;background:#1b3243;border:1px solid #3e586a;border-radius:12px;min-width:0}
 .hw-window .hw-heading{margin-bottom:6px}.hw-window p,.hw-items{font-size:13px;color:#b7ccd9;overflow-wrap:anywhere}
 .hw-window-line{display:flex;gap:12px;align-items:end;flex-wrap:wrap}.hw-window-line label{flex:0 1 auto}.hw-window-line label.hw-check{align-self:center}.hw-window-line .hw-actions{margin-left:auto}
 .hw-window-line input[type=time]{width:125px}.hw-window-line select{width:235px}.hw-pending{color:#ffd078!important}.hw-ok{color:#8ee0bc}.hw-error,[data-error]{color:#ffb8b8!important}.hw-empty{padding:24px}
 .hw-dialog{background:#152b3b;color:#eef6fc;border:1px solid #56758c;border-radius:16px;width:min(850px,calc(100vw - 32px));max-height:90dvh;padding:24px;color-scheme:dark}
 .hw-dialog::backdrop{background:#06121dcc}.hw-dialog p{color:#bbcfde}.hw-edit-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}.hw-days{display:flex;gap:14px;flex-wrap:wrap;margin:18px 0;border:1px solid #49667c;border-radius:9px;padding:14px}.hw-dialog section{margin-top:20px}
 .hw-item-row{display:grid;grid-template-columns:minmax(120px,1fr) 130px auto;gap:10px;align-items:end;margin:12px 0}.hw-modal-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:20px}.hw-dialog [hidden]{display:none!important}
 body.hw-programming .gao-main,body.hw-registries .gao-main{min-width:0}
 body.hw-programming .gao-header,body.hw-registries .gao-header{padding-left:76px!important}
 body.hw-programming .gao-sidebar .gao-brand,body.hw-registries .gao-sidebar .gao-brand{padding-right:48px!important}
 body.hw-programming #gao-mobile-menu-toggle,body.hw-registries #gao-mobile-menu-toggle{top:48px!important;transform:none!important}
 body.hw-programming:not(.gao-menu-collapsed):not(.gao-mobile-menu-closed) .gao-sidebar .gao-brand,body.hw-registries:not(.gao-menu-collapsed):not(.gao-mobile-menu-closed) .gao-sidebar .gao-brand{margin-top:54px!important}
 body.hw-registries #gao-structure-v45,body.hw-registries #gao-product-catalog{background:#142634!important;color:#eaf3fb!important;border-color:#3b566c!important}
 body.hw-registries #gao-structure-v45 :is(h1,h2,h3,h4,strong,b),body.hw-registries #gao-product-catalog :is(h2,h3,strong,b){color:#eef6fd!important}
 body.hw-registries #gao-structure-v45 :is(.unit-card,.client-card,.sector,.sector-row,.contact,.unit-list,.client-units,.sectors,.nested-unit,.empty,header,.toolbar),body.hw-registries #gao-product-catalog :is(td,th){background:#1b3345!important;color:#d5e4ef!important;border-color:#405c71!important}
 body.hw-registries #gao-structure-v45 p,body.hw-registries #gao-structure-v45 .eyebrow{color:#b7cddd!important}
 body.hw-registries #gao-structure-v45 :is(input,select,button),body.hw-registries #gao-product-catalog button{background:#243f53!important;color:#edf5fb!important;border-color:#526f85!important;font-style:normal!important}
 @media(max-width:700px){.hw-edit-grid{grid-template-columns:1fr 1fr}.hw-item-row{grid-template-columns:minmax(100px,1fr) 85px auto}.hw-dialog{padding:16px}.hw-window-line .hw-actions{margin-left:0;width:100%}.hw-window-line label:has(select){flex:1}.hw-window-line select{width:100%}}
 @media(max-width:440px){.hw-edit-grid{grid-template-columns:1fr}.hw-heading{align-items:flex-start}.hw-item-row{grid-template-columns:minmax(0,1fr) 80px}.hw-item-row button{grid-column:1/-1;justify-self:end}}
 `;document.head.append(style);
 function schedule(){clearTimeout(timer);timer=setTimeout(()=>{
  const path=location.pathname;document.body.classList.toggle('hw-programming',path==='/rouparia/contratos');document.body.classList.toggle('hw-registries',path==='/rouparia/cadastros');
  if(path!==lastPath){lastPath=path;dailyPath='';request++;busy=false;document.getElementById('homolog-window-editor')?.remove();document.getElementById('homolog-daily-routes')?.remove();document.querySelectorAll('.hw-dialog').forEach(d=>d.remove());}
  if(path==='/rouparia/contratos'&&!document.querySelector('#homolog-window-editor[data-loaded]'))load();
  else if(path!=='/rouparia/contratos')dailyRoutes();
 },150);}
 new MutationObserver(schedule).observe(document.documentElement,{childList:true,subtree:true});window.addEventListener('popstate',schedule);schedule();
})();
