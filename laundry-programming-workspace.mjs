import {connectWindows,filterWindows,groupSectors,scheduledItems,sortWindows,sameSlotCount,validWindow,clock,dayNames,shifts} from './laundry-programming-model.mjs';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number=n=>Number(n).toLocaleString('pt-BR');
let instance;

export async function mountProgrammingWorkspace(config){
 const main=document.querySelector('.gao-main');if(!main)return false;
 if(!instance)instance=new ProgrammingWorkspace(config);
 await instance.attach(main);return true;
}

class ProgrammingWorkspace{
 constructor(config){this.config=config;this.rows=[];this.items=[];this.products=[];this.clients=[];this.sectors=[];this.client='';this.sector='';this.filters={search:'',day:'',kind:'',pending:false,inactive:false};this.busy=true;this.loaded=false;this.generation=0;this.message='';this.error='';this.editContext=null;
  if(!document.querySelector('#lpw-styles')){const link=document.createElement('link');link.id='lpw-styles';link.rel='stylesheet';link.href='/laundry-programming-workspace.css?v=1';document.head.append(link);}
  let queued=false;this.observer=new MutationObserver(()=>{if(queued)return;queued=true;queueMicrotask(()=>{queued=false;if(location.pathname!=='/rouparia/contratos')return;const current=document.querySelector('.gao-main');if(current&&(!this.host?.isConnected||this.host.parentElement!==current))this.attach(current);this.scopeLegacyModal();this.lockNewButton();});});this.observer.observe(document.body,{childList:true,subtree:true});
 }
 async attach(main){
  if(location.pathname!=='/rouparia/contratos')return;
  if(!this.host?.isConnected){this.host=document.createElement('section');this.host.id='laundry-programming-workspace';main.prepend(this.host);}
  if(this.host.parentElement!==main)main.prepend(this.host);
  main.classList.add('lpw-active');document.querySelector('#homolog-window-editor')?.remove();
  if(!this.loaded){if(!this.loading)this.loading=this.loadAll().finally(()=>this.loading=null);await this.loading;}else this.render();
 }
 async rest(table,select,extra={}){
  const out=[];const session=window.GAO_AUTH_SESSION||await window.GAO_AUTH_READY;if(!session?.access_token)throw Error('Entre novamente no Portal.');
  for(let offset=0;;offset+=1000){const params=new URLSearchParams({select,order:'id.asc',limit:'1000',offset:String(offset),...extra});const response=await fetch(this.config.endpoint.replace(/rpc\/$/,'')+table+'?'+params,{headers:{apikey:this.config.key,Authorization:'Bearer '+session.access_token},signal:AbortSignal.timeout(20000)});const data=await response.json();if(!response.ok)throw Error(data.message||'Não foi possível carregar a programação.');out.push(...data);if(data.length<1000)return out;}
 }
 dialogOpen(){return !!document.querySelector('.lpw-modal,.gao-maintenance-modal');}
 async loadAll(){
  if(this.dialogOpen()){this.notice('Feche a edição antes de atualizar a lista.');return;}
  const gen=++this.generation;this.busy=true;this.error='';this.render();
  try{
   const windows=await this.config.rpc(this.config.listRpc);
   const [clients,units,sectors,delivery,collection,products]=await Promise.all([
    this.rest('laundry_clients','id,code,name,active'),this.rest('laundry_units','id,client_id,name,active'),this.rest('laundry_sectors','id,unit_id,name,active'),this.rest('laundry_delivery_schedules','id,sector_id'),this.rest('laundry_collection_schedules_v2','id,sector_id,client_id'),this.rest('laundry_products','id,code,name,active')]);
   if(gen!==this.generation)return;
   this.rows=connectWindows({windows:windows.rows||[],clients,units,sectors,delivery,collection});this.unmatched=(windows.rows||[]).length-this.rows.length;this.clients=clients.filter(c=>this.rows.some(r=>r.client_id===c.id)).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));this.products=products;this.sectors=sectors;this.units=units;this.loaded=true;
   if(!this.clients.some(c=>c.id===this.client)){this.client='';this.sector='';}
   if(this.client){await this.loadClient(this.client);return;}
  }catch(error){if(gen===this.generation)this.error=error.message;}
  if(gen===this.generation){this.busy=false;this.render();}
 }
 async loadClient(id){
  const gen=++this.generation;this.client=id;this.items=[];this.busy=true;this.error='';this.render();
  try{
   const ids=[...new Set(this.rows.filter(r=>r.client_id===id&&r.kind==='entrega').map(r=>r.id))];let items=[];
   for(let i=0;i<ids.length;i+=50)items.push(...await this.rest('laundry_delivery_schedule_items','id,schedule_id,product_id,quantity',{schedule_id:'in.('+ids.slice(i,i+50).join(',')+')'}));
   if(gen!==this.generation||this.client!==id)return;
   this.items=items;
  }catch(error){if(gen===this.generation)this.error=error.message;}
  if(gen===this.generation){this.busy=false;this.render();}
 }
 notice(message){this.message=message;const node=this.host?.querySelector('[data-lpw-message]');if(node)node.textContent=message;}
 selectedRows(){return filterWindows(this.rows,{...this.filters,client:this.client});}
 lockNewButton(){const button=this.host?.querySelector('[data-new-schedule]');if(button){button.disabled=this.busy||!this.client||!!this.error;button.title=this.client?'Criar programação para este cliente':'Selecione um cliente primeiro';button.onclick=this.wrapNewButton(button.onclick);}}
 wrapNewButton(original){if(!original||original.lpwWrapped)return original;const fn=e=>{this.editContext={client:this.client,sector:this.sector,create:true};original(e);};fn.lpwWrapped=true;return fn;}
 render(){
  if(!this.host?.isConnected)return;
  const selected=this.clients.find(c=>c.id===this.client),rows=this.selectedRows(),groups=groupSectors(rows);
  if(!groups.some(g=>g.id===this.sector))this.sector=groups[0]?.id||'';
  const sector=groups.find(g=>g.id===this.sector),disabled=this.busy?'disabled':'';
  const clientPending=this.rows.filter(r=>r.client_id===this.client&&r.active&&r.timing_pending).length;
  const empty=this.error?`<div class="lpw-empty" role="alert">${esc(this.error)}<p><button data-retry>Tentar novamente</button></p></div>`:this.busy?`<div class="lpw-empty" role="status">Carregando ${selected?'a programação de '+esc(selected.name):'clientes e programações'}… Os setores ficam bloqueados até concluir.</div>`:!this.client?'<div class="lpw-empty"><h2>Comece pelo cliente</h2><p>Escolha um cliente acima para conferir os setores, as peças previstas e os horários de entrega e coleta.</p></div>':!groups.length?'<div class="lpw-empty">Nenhum setor neste filtro. Altere o dia, o tipo ou a opção de pendências.</div>':`<div class="lpw-body"><aside class="lpw-sectors" aria-label="Setores do cliente">${groups.map(g=>`<button class="lpw-sector" data-sector="${g.id}" aria-pressed="${g.id===this.sector}"><b>${esc(g.name)}</b><span>${esc(g.unit)}</span><span>${g.rows.filter(r=>r.kind==='entrega').length} entregas · ${g.rows.filter(r=>r.kind==='coleta').length} coletas</span>${g.rows.some(r=>r.timing_pending&&r.active)?'<span class="lpw-status pending">Horário pendente</span>':''}</button>`).join('')}</aside><div class="lpw-detail"><div class="lpw-card"><div class="lpw-kicker">${esc(selected.name)} · ${esc(sector.unit)}</div><h2>${esc(sector.name)}</h2><p>Peças e quantidades por entrega. Horários e dias aparecem em cada programação.</p></div>${sortWindows(sector.rows).map(r=>this.routeHTML(r)).join('')}</div></div>`;
  this.host.innerHTML=`<div class="lpw-card"><div class="lpw-heading gao-program-schedule-head"><div><div class="lpw-kicker">ROUPARIA · PLANEJAMENTO</div><h1>Programação por cliente e setor</h1><p>Confira o que cada setor recebe e quando acontece cada entrega ou coleta.</p></div><button data-refresh ${disabled}>Atualizar lista</button></div>
  <div class="lpw-filters" data-gao-filter><label>1. Cliente<select id="lpw-client" ${!this.loaded?'disabled':''}><option value="">Selecione um cliente</option>${this.clients.map(c=>`<option value="${c.id}" ${c.id===this.client?'selected':''}>${esc(c.code?c.code+' — ':'')}${esc(c.name)}</option>`).join('')}</select></label><label>Buscar setor<input id="lpw-search" placeholder="Nome do setor" value="${esc(this.filters.search)}" ${!this.client||this.busy?'disabled':''}></label><label>Dia da semana<select id="lpw-day" ${disabled}><option value="">Todos os dias</option>${[1,2,3,4,5,6,0].map(d=>`<option value="${d}" ${String(d)===this.filters.day?'selected':''}>${dayNames[d]}</option>`).join('')}</select></label><label>Tipo<select id="lpw-kind" ${disabled}><option value="">Entregas e coletas</option><option value="entrega" ${this.filters.kind==='entrega'?'selected':''}>Só entregas</option><option value="coleta" ${this.filters.kind==='coleta'?'selected':''}>Só coletas</option></select></label></div>
  <div class="lpw-checks" data-gao-filter><label><input type="checkbox" id="lpw-pending" ${this.filters.pending?'checked':''} ${disabled}> Só horários pendentes</label><label><input type="checkbox" id="lpw-inactive" ${this.filters.inactive?'checked':''} ${disabled}> Mostrar inativas</label></div>
  ${this.client&&!this.busy?`<p class="lpw-alert">${clientPending} horários pendentes neste cliente. Continuam na fila e fora do cálculo de atraso, pontualidade e SLA. <button data-pending>Ver pendências</button></p>`:''}
  <div class="lpw-message" data-lpw-message role="status">${esc(this.message)}</div></div>
  ${this.client&&!this.busy&&!this.error?`<div class="lpw-summary"><article><strong>${groups.length}</strong><span>Setores no filtro</span></article><article><strong>${rows.filter(r=>r.kind==='entrega').length}</strong><span>Entregas no filtro</span></article><article><strong>${rows.filter(r=>r.kind==='coleta').length}</strong><span>Coletas no filtro</span></article><article><strong>${rows.filter(r=>r.timing_pending&&r.active).length}</strong><span>Horários pendentes</span></article></div>`:''}
  ${this.unmatched?`<p class="lpw-alert">${this.unmatched} programações sem vínculo completo de cliente/setor. Não foram misturadas nesta lista; confira o cadastro.</p>`:''}${empty}`;
  this.bind();this.lockNewButton();
 }
 routeHTML(r){
  const items=r.kind==='entrega'?scheduledItems(r.id,this.items,this.products):[];
  const total=items.reduce((n,i)=>n+Number(i.quantity||0),0);
  const complete=items.every(i=>i.quantity!==null&&i.quantity!==undefined&&Number.isFinite(Number(i.quantity)));
  const state=!r.active?'Inativa':r.timing_pending?'Horário pendente':'Horário confirmado';
  const time=clock(r.start_time)+(r.end_time?'–'+clock(r.end_time):' · fim não informado');
  return `<article class="lpw-route" data-window="${r.id}" data-kind="${r.kind}"><div class="lpw-route-header"><div><b>${r.kind==='entrega'?'Entrega de roupa limpa':'Coleta de roupa suja'} · ${dayNames[r.weekday]}</b><small>${shifts[r.shift]||esc(r.shift)} · ${r.timing_pending?'Horário original: ':''}${esc(time)}</small></div><span class="lpw-status ${!r.active?'inactive':r.timing_pending?'pending':''}">${state}</span></div>
   ${r.timing_pending?'<p class="lpw-alert">Confirme a janela para incluir esta rota nos indicadores de horário.</p>':''}
   ${sameSlotCount(r,this.rows)>1?'<p class="lpw-alert">Há mais de uma janela neste dia e turno. Confira as programações; nenhuma será removida automaticamente.</p>':''}
   <div class="lpw-pieces">${r.kind==='coleta'?'<p>O peso e os sacos são registrados na coleta. Não há quantidade fixa de peças prevista para esta rota.</p>':items.length?`<div class="lpw-kicker">PEÇAS PREVISTAS NESTA ENTREGA</div>${items.map(i=>`<div class="lpw-piece"><span>${esc(i.name)}</span><b>${i.quantity===null||i.quantity===undefined?'Não informada':number(i.quantity)+' un.'}</b></div>`).join('')}<div class="lpw-total">${complete?'Total: '+number(total)+' peças por entrega':'Total incompleto: confira as quantidades cadastradas.'}</div>`:'<p class="lpw-alert">Sem peças cadastradas nesta entrega. Confira a programação antes de usar este total.</p>'}</div>
   <div class="lpw-actions"><button data-edit-window="${r.id}" data-kind="${r.kind}">Editar horário</button>${r.kind==='entrega'?`<button class="gao-edit-schedule" data-edit-pieces="${r.id}" data-schedule-id="${r.id}">Editar peças e programação</button>`:''}</div></article>`;
 }
 bind(){
  const host=this.host;
  host.querySelector('[data-refresh]').onclick=()=>this.loadAll();host.querySelector('[data-retry]')?.addEventListener('click',()=>this.client?this.loadClient(this.client):this.loadAll());
  host.querySelector('#lpw-client').onchange=e=>{if(this.dialogOpen())return;this.sector='';this.filters.search='';this.message='';this.loadClient(e.target.value);};
  for(const [id,key] of [['lpw-day','day'],['lpw-kind','kind'],['lpw-pending','pending'],['lpw-inactive','inactive']])host.querySelector('#'+id).onchange=e=>{this.filters[key]=e.target.type==='checkbox'?e.target.checked:e.target.value;this.render();};
  host.querySelector('#lpw-search').oninput=e=>{this.filters.search=e.target.value;const at=e.target.selectionStart;this.render();const input=this.host.querySelector('#lpw-search');input.focus();input.setSelectionRange(at,at);};
  host.querySelector('[data-pending]')?.addEventListener('click',()=>{this.filters.pending=true;this.render();});
  host.querySelectorAll('[data-sector]').forEach(b=>b.onclick=()=>{if(this.busy)return;this.sector=b.dataset.sector;this.render();});
  host.querySelectorAll('[data-edit-window]').forEach(b=>b.onclick=()=>this.editWindow(this.rows.find(r=>r.id===b.dataset.editWindow&&r.kind===b.dataset.kind)));
  host.querySelectorAll('[data-edit-pieces]').forEach(b=>b.addEventListener('click',()=>{const row=this.rows.find(r=>r.id===b.dataset.editPieces&&r.kind==='entrega');this.editContext={client:row.client_id,sector:row.sector_id,row};},true));
 }
 scopeLegacyModal(){
  const modal=document.querySelector('.gao-maintenance-modal');if(!modal||modal.dataset.lpwScoped||!this.editContext)return;
  const context=this.editContext,client=this.clients.find(c=>c.id===context.client),sector=this.sectors.find(s=>s.id===context.sector);modal.dataset.lpwScoped='1';
  const title=modal.querySelector('h2');if(title){const p=document.createElement('p');p.textContent=(client?.name||'')+(sector?' · '+sector.name:'');title.after(p);}
  const select=modal.querySelector('select[name=sector_id]');if(select){const unitIds=new Set(this.units.filter(u=>u.client_id===context.client).map(u=>u.id));const allowed=new Set(this.sectors.filter(s=>unitIds.has(s.unit_id)).map(s=>s.id));for(const option of [...select.options])if(!allowed.has(option.value))option.remove();if(allowed.has(context.sector))select.value=context.sector;}
 }
 editWindow(row){
  if(!row||this.busy||this.dialogOpen())return;
  const modal=document.createElement('div');modal.className='lpw-modal';modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');modal.setAttribute('aria-labelledby','lpw-edit-title');
  modal.innerHTML=`<div class="lpw-dialog"><h2 id="lpw-edit-title">Editar horário</h2><p><b>${esc(row.client)} · ${esc(row.sector)}</b><br>${dayNames[row.weekday]} · ${row.kind==='entrega'?'Entrega':'Coleta'}</p>${row.timing_pending?'<p class="lpw-help">O horário original está preservado. Só uma janela válida confirma esta programação.</p>':''}<form data-gao-draft="programming-window:${row.kind}:${row.id}"><div class="lpw-form-grid"><label>Início<input type="time" name="start" value="${clock(row.start_time)}" required></label><label>Fim<input type="time" name="end" value="${clock(row.end_time)}" required></label><label>Turno<select name="shift">${Object.entries(shifts).map(([k,v])=>`<option value="${k}" ${row.shift===k?'selected':''}>${v}</option>`).join('')}</select></label></div><p class="lpw-help">Manhã 03:00–12:00 · Tarde 12:01–17:00 · Noite 17:01–22:00</p><label class="lpw-check"><input type="checkbox" name="active" ${row.active?'checked':''}> Programação ativa</label><p class="lpw-error" role="alert"></p><div class="lpw-actions"><button type="button" data-close>Cancelar</button>${row.active?'<button type="button" class="lpw-danger" data-deactivate>Desativar sem apagar</button>':''}<button class="lpw-primary" type="submit">Salvar horário</button></div></form></div>`;
  document.body.append(modal);const form=modal.querySelector('form');let saving=false;
  const initial=new FormData(form);const changed=()=>[...new FormData(form)].toString()!==[...initial].toString();
  const close=()=>{if(saving)return;if(changed()&&!confirm('Descartar as alterações deste horário?'))return;window.GAO_FORM_GUARD?.saved(form);modal.remove();};
  modal.querySelector('[data-close]').onclick=close;modal.addEventListener('keydown',e=>{if(e.key==='Escape')close();if(e.key==='Tab'){const fields=[...modal.querySelectorAll('input,select,button')].filter(x=>!x.disabled);const first=fields[0],last=fields.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}}});
  const save=async deactivate=>{
   const start=deactivate?clock(row.start_time):form.elements.start.value,end=deactivate?clock(row.end_time):form.elements.end.value,shift=deactivate?row.shift:form.elements.shift.value;
   if(!deactivate&&!validWindow(start,end,shift)){modal.querySelector('.lpw-error').textContent='Informe fim maior que início e os dois horários dentro do turno escolhido.';return;}
   if(deactivate&&!confirm('Desativar esta programação sem apagar seu histórico?'))return;
   saving=true;modal.querySelectorAll('button').forEach(b=>b.disabled=true);
   try{await this.config.rpc(this.config.saveRpc,{p_id:row.id,p_kind:row.kind,p_start:start||null,p_end:end||null,p_shift:shift,p_active:deactivate?false:form.elements.active.checked,p_expected_updated_at:row.updated_at});window.GAO_FORM_GUARD?.saved(form);modal.remove();this.message='Horário salvo. Alteração registrada com usuário e data/hora.';await this.loadAll();}
   catch(error){modal.querySelector('.lpw-error').textContent=error.message;saving=false;modal.querySelectorAll('button').forEach(b=>b.disabled=false);}
  };
  form.onsubmit=e=>{e.preventDefault();save(false);};modal.querySelector('[data-deactivate]')?.addEventListener('click',()=>save(true));form.elements.start.focus();
 }
}
