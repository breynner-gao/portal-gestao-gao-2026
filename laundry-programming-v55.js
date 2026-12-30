/* V55 — Filtro seguro de Programações por Cliente.
   Regra: cada linha é filtrada pelo ID real da programação -> sector_id -> unit_id -> client_id.
   Nunca usa nome de setor, evitando mistura entre clientes com setores homônimos.
   Seleção em massa fica desabilitada nesta visão para impedir ações em linhas ocultas. */
const SUPABASE_URL='https://fquzuxdqvhecijjuxbmg.supabase.co';
const ANON_KEY='sb_publishable_icrk6TaZexgiSIq63zX_ng_40JGaYlJ';
const authHeaders=()=>{let token='';try{const raw=localStorage.getItem('sb-fquzuxdqvhecijjuxbmg-auth-token');const obj=raw?JSON.parse(raw):null;token=obj?.access_token||obj?.currentSession?.access_token||''}catch{}return{apikey:ANON_KEY,Authorization:`Bearer ${token||ANON_KEY}`}};
async function rest(table,select='*',order='name.asc'){const q=new URLSearchParams({select});if(order)q.set('order',order);const r=await fetch(`${SUPABASE_URL}/rest/v1/${table}?${q}`,{headers:authHeaders()});if(!r.ok)throw new Error(await r.text());return r.json()}
let selectedClient='';let scheduleClient=new Map();let relationData={clients:[],units:[],sectors:[],schedules:[],scheduleItems:[],products:[],sectorClient:new Map()};let observer=null;let applying=false;let relationRefreshTimer=null;let saveHooked=false;
function lockBulk(table){
  const head=table?.querySelector('thead th.schedule-check-col'); if(head){head.style.visibility='hidden';head.querySelector('input')?.setAttribute('disabled','disabled')}
  document.querySelectorAll('.schedule-bulk-bar').forEach(x=>x.style.display='none');
}
function applyFilter(){
  if(applying||location.pathname!='/rouparia/contratos')return; applying=true;
  try{
    const wrap=document.querySelector('.laundry-schedule-table'),table=wrap?.querySelector('table'),filters=document.querySelector('.laundry-schedule-filters');if(!table){renderScheduleList(document.querySelector('#gao-program-client-accordion'));return;}
    const visible=!!selectedClient;wrap.style.display=visible?'':'none';if(filters)filters.style.display=visible?'':'none';lockBulk(table);
    let count=0;
    table.querySelectorAll('tbody tr').forEach(tr=>{
      const sid=tr.dataset.scheduleId||'';const show=visible&&scheduleClient.get(sid)===selectedClient;
      tr.style.display=show?'':'none';
      const cb=tr.querySelector('td.schedule-check-col input');if(cb){cb.disabled=!show;cb.closest('td').style.visibility=show?'':'hidden'}
      if(show)count++;
    });
    const info=document.querySelector('#gao-client-program-count');if(info)info.textContent=visible?`${count} programação(ões) deste cliente`:'Selecione um cliente para visualizar as programações.';
  }finally{applying=false}
}
async function loadRelations(){
  const [clients,units,sectors,schedules,scheduleItems,products]=await Promise.all([
    rest('laundry_clients','id,code,name,active'),rest('laundry_units','id,client_id,name,active'),rest('laundry_sectors','id,unit_id,name,active'),rest('laundry_delivery_schedules','id,sector_id,active,weekday,shift,scheduled_time,window_end,timing_pending','weekday.asc'),rest('laundry_delivery_schedule_items','id,schedule_id,product_id,quantity','id.asc'),rest('laundry_products','id,code,name,category,active','name.asc')
  ]);
  const unitClient=new Map(units.map(u=>[u.id,u.client_id]));const sectorClient=new Map(sectors.map(s=>[s.id,unitClient.get(s.unit_id)||'']));
  scheduleClient=new Map(schedules.map(s=>[s.id,sectorClient.get(s.sector_id)||'']));
  relationData={clients,units,sectors,schedules,scheduleItems,products,sectorClient};
  return relationData;
}
async function refreshRelationsAndFilter(){
  try{
    await loadRelations();
    applyFilter();renderScheduleList(document.querySelector('#gao-program-client-accordion'));
    const info=document.querySelector('#gao-client-program-count');
    // Atualiza também os contadores dos cartões sem desmontar a seleção atual.
    const host=document.querySelector('#gao-program-client-accordion');
    if(host){
      const {clients,sectors,schedules,sectorClient}=await loadRelations();
      host.querySelectorAll('.gao-program-client-card').forEach(btn=>{
        const cid=btn.dataset.clientId||'';
        const c=clients.find(x=>x.id===cid); if(!c)return;
        const sectorIds=new Set(sectors.filter(x=>sectorClient.get(x.id)===cid&&x.active!==false).map(x=>x.id));
        const programCount=schedules.filter(x=>sectorIds.has(x.sector_id)).length;
        const em=btn.querySelector('em'); if(em)em.textContent=`${sectorIds.size} setor(es) • ${programCount} programação(ões)`;
      });
    }
  }catch(e){console.error('[GAO V55 refresh]',e)}
}
function renderScheduleList(host){
  const panel=host?.querySelector('#gao-program-schedule-list'); if(!panel)return;
  if(!document.getElementById('gao-program-schedule-style')){
    const st=document.createElement('style');st.id='gao-program-schedule-style';st.textContent='.gao-program-schedule{margin-top:18px;background:#fff;border:1px solid #d5e3ee;border-radius:12px;padding:16px}.gao-program-schedule-head{display:flex;justify-content:space-between;gap:12px;align-items:center;margin-bottom:10px}.gao-program-schedule h3{margin:0;color:#082d52}.gao-program-schedule table{width:100%;border-collapse:collapse;font-size:13px}.gao-program-schedule th{background:#205987;color:#fff;text-align:left;padding:10px}.gao-program-schedule td{padding:10px;border-bottom:1px solid #e5edf4;color:#315675;vertical-align:top}.gao-program-schedule .pieces{color:#315675;line-height:1.45}.gao-program-schedule .pieces strong{display:block;color:#082d52}.gao-program-schedule .total{font-weight:900;color:#082d52;white-space:nowrap}.gao-program-schedule .empty{padding:18px;color:#6a8298}.gao-program-schedule .status{color:#14824b;font-weight:800}';document.head.appendChild(st);
  }
  if(!selectedClient){panel.innerHTML='';return}
  const clean=v=>String(v??'').replace(/[&<>"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m]));
  const sectorMap=new Map((relationData.sectors||[]).map(s=>[s.id,s]));
  const productMap=new Map((relationData.products||[]).map(p=>[p.id,p]));
  const itemsBySchedule=new Map();
  (relationData.scheduleItems||[]).forEach(item=>{if(!itemsBySchedule.has(item.schedule_id))itemsBySchedule.set(item.schedule_id,[]);itemsBySchedule.get(item.schedule_id).push(item)});
  const rows=(relationData.schedules||[]).filter(s=>scheduleClient.get(s.id)===selectedClient&&s.active!==false);
  const day=['Domingo','Segunda-feira','Terça-feira','Quarta-feira','Quinta-feira','Sexta-feira','Sábado'];
  const html=rows.map(s=>{
    const sec=sectorMap.get(s.sector_id);
    const items=itemsBySchedule.get(s.id)||[];
    const total=items.reduce((sum,i)=>sum+Number(i.quantity||0),0);
    const pieces=items.length?items.map(i=>{const p=productMap.get(i.product_id);return '<span><strong>'+clean(p?.name||p?.code||'Peça não identificada')+'</strong> '+clean(Number(i.quantity||0).toLocaleString('pt-BR'))+' un.</span>'}).join('<br>'):'<span>Sem peças cadastradas</span>';
    const time=String(s.scheduled_time||'').slice(0,5);
    const end=String(s.window_end||'').slice(0,5);
    return '<tr data-schedule-id="'+clean(s.id)+'"><td>'+clean(sec?.name||'Setor não identificado')+'</td><td>'+clean(day[Number(s.weekday)]||s.weekday||'—')+'</td><td>'+clean(s.shift||'—')+'</td><td>'+clean(end?time+'–'+end:time||'—')+'</td><td class="pieces">'+pieces+'</td><td class="total">'+clean(total.toLocaleString('pt-BR'))+' un.</td><td class="status" style="color:'+(s.timing_pending?'#b7791f':'#14824b')+'">'+(s.timing_pending?'Horário pendente':'Ativa')+'</td><td><button type="button" class="gao-edit-schedule" data-schedule-id="'+clean(s.id)+'">Editar</button></td></tr>';
  }).join('');
  panel.innerHTML='<div class="gao-program-schedule"><div class="gao-program-schedule-head"><div><h3>Programações cadastradas</h3><span>Itens previstos para entrega e base do SLA</span></div><span>'+rows.length+' programação(ões)</span></div>'+(rows.length?'<div style="overflow:auto"><table><thead><tr><th>Setor</th><th>Dia</th><th>Período</th><th>Horário</th><th>Peças previstas</th><th>Total</th><th>Status</th><th>Ações</th></tr></thead><tbody>'+html+'</tbody></table></div>':'<div class="empty">Nenhuma programação ativa encontrada para este cliente.</div>')+'</div>';
}
function findButton(text){return [...document.querySelectorAll('button')].find(b=>(b.textContent||'').trim().toLowerCase()===text.toLowerCase())}
function hookAutoRefresh(){
  if(location.pathname!='/rouparia/contratos')return;
  const form=document.querySelector('.laundry-schedule-form');
  if(!form||form.dataset.gaoAutoRefresh==='1')return;
  form.dataset.gaoAutoRefresh='1';
  form.addEventListener('submit',()=>{
    // O salvamento é assíncrono no app principal. Reconsulta em janelas curtas,
    // sem exigir F5 nem clique em "Atualizar lista".
    [700,1500,3000].forEach(ms=>setTimeout(()=>{
      const update=findButton('Atualizar lista');
      if(update&&!update.disabled) update.click();
      clearTimeout(relationRefreshTimer);
      relationRefreshTimer=setTimeout(refreshRelationsAndFilter,250);
    },ms));
  },true);
}
async function mount(){
  if(location.pathname!='/rouparia/contratos'||document.querySelector('#gao-program-client-accordion'))return;
  const h=[...document.querySelectorAll('h2')].find(x=>x.textContent.trim()==='Programações cadastradas');if(!h)return;
  const sectionHeading=h.closest('.section-heading');if(!sectionHeading)return;
  const host=document.createElement('div');host.id='gao-program-client-accordion';host.className='gao-client-programming';
  host.innerHTML=`<div class="gao-client-programming-head"><div><p class="eyebrow">VISUALIZAÇÃO POR CLIENTE</p><h3>Programações por cliente</h3><p id="gao-client-program-count">Selecione um cliente para visualizar as programações.</p></div><button type="button" id="gao-collapse-programs" class="secondary-button compact" style="display:none">Recolher</button></div><div id="gao-program-client-list" class="gao-program-client-list"><span>Carregando clientes...</span></div><div id="gao-program-schedule-list"></div>`;
  sectionHeading.parentNode.insertBefore(host,sectionHeading);const desc=sectionHeading.querySelector('.section-description');if(desc)desc.style.display='none';
  try{
    const {clients,sectors,schedules,sectorClient}=await loadRelations();const list=host.querySelector('#gao-program-client-list');list.innerHTML='';
    const active=clients.filter(c=>c.active!==false);if(!active.length){list.innerHTML='<span>Nenhum cliente ativo cadastrado.</span>';return}
    active.forEach(c=>{
      const sectorIds=new Set(sectors.filter(s=>sectorClient.get(s.id)===c.id&&s.active!==false).map(s=>s.id));
      const programCount=schedules.filter(s=>sectorIds.has(s.sector_id)).length;
      const btn=document.createElement('button');btn.type='button';btn.className='gao-program-client-card';btn.dataset.clientId=c.id;
      btn.innerHTML=`<span><small>${c.code||''}</small><strong>${c.name||'Cliente'}</strong><em>${sectorIds.size} setor(es) • ${programCount} programação(ões)</em></span><b>⌄</b>`;
      btn.onclick=()=>{const same=selectedClient===c.id;selectedClient=same?'':c.id;list.querySelectorAll('.gao-program-client-card').forEach(x=>x.classList.remove('active'));if(!same)btn.classList.add('active');host.querySelector('#gao-collapse-programs').style.display=same?'none':'';applyFilter();renderScheduleList(host)};list.appendChild(btn)
    });
    host.querySelector('#gao-collapse-programs').onclick=()=>{selectedClient='';list.querySelectorAll('.gao-program-client-card').forEach(x=>x.classList.remove('active'));host.querySelector('#gao-collapse-programs').style.display='none';applyFilter();renderScheduleList(host)};
    applyFilter();renderScheduleList(host);const tbody=document.querySelector('.laundry-schedule-table tbody');if(tbody){observer?.disconnect();observer=new MutationObserver(()=>{clearTimeout(relationRefreshTimer);relationRefreshTimer=setTimeout(refreshRelationsAndFilter,180)});observer.observe(tbody,{childList:true})}
  }catch(e){console.error('[GAO V55]',e);host.querySelector('#gao-program-client-list').innerHTML='<span>Não foi possível carregar os clientes/programações.</span>'}
}
let last='';(window.GAO_FORM_GUARD?.interval||setInterval)(()=>{if(location.pathname!==last){last=location.pathname;selectedClient='';scheduleClient.clear();observer?.disconnect();observer=null}if(location.pathname==='/rouparia/contratos'){mount();hookAutoRefresh()}},500);
