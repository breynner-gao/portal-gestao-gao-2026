/* Exclusivo da homologação: edição auditada e geração manual. */
(() => {
 'use strict';
 const endpoint='https://aotvwmuddqkqrvadngsn.supabase.co/rest/v1/rpc/';
 const key='sb_publishable_ItinV-uY40ibPEegIcfotw_laEMvH-F';
 const days=['Domingo','Segunda-feira','Terça-feira','Quarta-feira','Quinta-feira','Sexta-feira','Sábado'];
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const clock=v=>v?.slice(0,5)||'';
 let rows=[],client='',onlyPending=true,showInactive=false,busy=false,lastPath='',attemptedPath='',timer;
 async function rpc(name,body={}){
  const session=window.GAO_AUTH_SESSION||await window.GAO_AUTH_READY;
  if(!session?.access_token)throw Error('Entre na homologação.');
  const res=await fetch(endpoint+name,{method:'POST',headers:{apikey:key,Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
  const data=await res.json();if(!res.ok)throw Error(data.message||'Não foi possível concluir.');return data;
 }
 function valid(start,end,shift){const band={MANHA:['03:00','12:00'],TARDE:['12:01','17:00'],NOITE:['17:01','22:00']}[shift];return !!(start&&end&&end>start&&band&&start>=band[0]&&end<=band[1]);}
 function render(){
  const host=document.getElementById('homolog-window-editor');if(!host)return;
  const count=rows.filter(x=>x.timing_pending&&x.active).length;
  const filtered=rows.filter(x=>(!client||x.client===client)&&(showInactive||x.active)&&(!onlyPending||x.timing_pending));
  const groups=new Map();for(const row of filtered){const k=[row.client,row.sector,row.weekday,row.kind].join('|');if(!groups.has(k))groups.set(k,[]);groups.get(k).push(row);}
  host.innerHTML=`<header><div><h2>Janelas por setor e dia</h2><p>Sem horário confirmado, a rota fica na fila e fora de atraso, pontualidade e SLA.</p></div><button type="button" id="homolog-window-refresh">Atualizar</button></header>
   <div class="hw-notice"><strong>${count} janelas com horário pendente</strong><button type="button" id="hw-pending">Ver somente pendentes</button></div>
   <div class="hw-filters"><label>Cliente<select id="hw-client"><option value="">Todos</option>${[...new Set(rows.map(x=>x.client))].sort().map(c=>`<option ${c===client?'selected':''}>${esc(c)}</option>`).join('')}</select></label><label><input type="checkbox" id="hw-only" ${onlyPending?'checked':''}> Só pendentes</label><label><input type="checkbox" id="hw-inactive" ${showInactive?'checked':''}> Mostrar inativas</label></div>
   <p class="hw-result" role="status"></p><div class="hw-list">${[...groups.values()].map(group=>`<section class="hw-group"><h3>${esc(group[0].client)} · ${esc(group[0].sector)} · ${days[group[0].weekday]} · ${group[0].kind==='entrega'?'Entrega':'Coleta'}</h3>${group.length>1?'<p class="hw-alert">Há mais de uma programação neste setor/dia. Confira lado a lado e escolha qual manter; nada será apagado.</p>':''}<div class="hw-cards">${group.map(r=>`<form data-window="${r.id}" data-kind="${r.kind}"><strong class="${r.timing_pending?'hw-pending':'hw-ok'}">${r.timing_pending?'Horário pendente':'Horário confirmado'}${r.active?'':' · Inativa'}</strong><small>${esc(r.timing_pending_reason||'')}</small><label>Início<input name="start" type="time" value="${clock(r.start_time)}" required></label><label>Fim<input name="end" type="time" value="${clock(r.end_time)}" required></label><label>Turno<select name="shift">${[['MANHA','Manhã · 03:00–12:00'],['TARDE','Tarde · 12:01–17:00'],['NOITE','Noite · 17:01–22:00']].map(([v,l])=>`<option value="${v}" ${r.shift===v?'selected':''}>${l}</option>`).join('')}</select></label><label><input type="checkbox" name="active" ${r.active?'checked':''}> Ativa</label><div><button type="submit">Salvar janela</button>${r.active?'<button type="button" data-deactivate>Desativar sem apagar</button>':''}</div><small>Última atualização: ${esc(new Date(r.updated_at).toLocaleString('pt-BR'))}</small></form>`).join('')}</div></section>`).join('')||'<p>Nenhuma janela neste filtro.</p>'}</div>`;
  host.querySelector('#hw-client').onchange=e=>{client=e.target.value;render();};host.querySelector('#hw-only').onchange=e=>{onlyPending=e.target.checked;render();};host.querySelector('#hw-inactive').onchange=e=>{showInactive=e.target.checked;render();};host.querySelector('#hw-pending').onclick=()=>{onlyPending=true;render();};host.querySelector('#homolog-window-refresh').onclick=()=>load(true);
  host.querySelectorAll('form[data-window]').forEach(form=>{
   const row=rows.find(r=>r.id===form.dataset.window&&r.kind===form.dataset.kind);
   async function save(deactivate){
    const start=deactivate?clock(row.start_time):form.elements.start.value,end=deactivate?clock(row.end_time):form.elements.end.value,shift=deactivate?row.shift:form.elements.shift.value;
    if(!deactivate&&!valid(start,end,shift)){form.querySelector('[name=end]').setCustomValidity('Informe fim maior que o início, dentro do turno.');form.reportValidity();return;}
    form.querySelector('[name=end]').setCustomValidity('');form.querySelectorAll('button').forEach(b=>b.disabled=true);
    try{await rpc('homolog_save_window',{p_id:row.id,p_kind:row.kind,p_start:start||null,p_end:end||null,p_shift:shift,p_active:deactivate?false:form.elements.active.checked,p_expected_updated_at:row.updated_at});await load(true);host.querySelector('.hw-result').textContent='Janela salva. Alteração registrada com usuário e horário.';}catch(e){host.querySelector('.hw-result').textContent=e.message;form.querySelectorAll('button').forEach(b=>b.disabled=false);}
   }
   form.onsubmit=e=>{e.preventDefault();save(false);};form.querySelector('[data-deactivate]')?.addEventListener('click',()=>save(true));form.elements.end.oninput=()=>form.elements.end.setCustomValidity('');
  });
 }
 async function load(force=false){
  if(busy)return;const program=location.pathname==='/rouparia/contratos';if(!program&&!location.pathname.startsWith('/rouparia'))return;
  if(program){
   const main=document.querySelector('.gao-main');if(!main)return;
   attemptedPath=location.pathname;busy=true;
   try{const {mountProgrammingWorkspace}=await import('/laundry-programming-workspace.mjs?v=1');await mountProgrammingWorkspace({endpoint,key,rpc,listRpc:'homolog_schedule_windows',saveRpc:'homolog_save_window'});}
   catch(error){const note=document.createElement('p');note.setAttribute('role','alert');note.textContent='Não foi possível abrir a Programação: '+error.message;main.prepend(note);}
   finally{busy=false;}
   return;
  }
  const parent=document.querySelector('.gao-main,main,.gao-body');if(!parent)return;attemptedPath=location.pathname;busy=true;
  try{
   const data=await rpc('homolog_schedule_windows');rows=data.rows||[];
   if(data.canGenerate&&!document.getElementById('homolog-daily-routes')){
    const box=document.createElement('section');box.id='homolog-daily-routes';box.className='hw-panel';box.innerHTML='<strong>Rotas do dia · homologação</strong><button type="button">Gerar rotas do dia</button><span role="status"></span>';parent.prepend(box);
    box.querySelector('button').onclick=async e=>{e.target.disabled=true;try{const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());const r=await rpc('homolog_generate_routes',{p_date:date});box.querySelector('span').textContent=`Pronto: ${r.deliveries} entregas e ${r.collections} coletas criadas. As rotas existentes foram preservadas.`;document.querySelector('#v622-refresh')?.click();}catch(err){box.querySelector('span').textContent=err.message;}finally{e.target.disabled=false;}};
   }
   if(program){let host=document.getElementById('homolog-window-editor');if(!host){host=document.createElement('section');host.id='homolog-window-editor';host.className='hw-panel';parent.prepend(host);}render();}
  }catch(e){if(force){const s=document.querySelector('#homolog-window-editor .hw-result');if(s)s.textContent=e.message;}}
  finally{busy=false;}
 }
 const style=document.createElement('style');style.textContent='.hw-panel{padding:20px;margin:16px 0;border:1px solid #527082;border-radius:14px;background:#172a38;color:#edf5fb}.hw-panel h2,.hw-panel h3{color:inherit}.hw-panel header{display:flex;justify-content:space-between;gap:12px;background:none;border:0}.hw-notice{display:flex;align-items:center;gap:16px;padding:12px;background:#4c391d;border-radius:8px}.hw-filters{display:flex;flex-wrap:wrap;align-items:center;gap:16px;margin:16px 0}.hw-list{max-height:680px;overflow:auto}.hw-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:12px}.hw-cards form{padding:16px;border:1px solid #4a6576;border-radius:10px;display:grid;gap:9px;background:#203949}.hw-cards label{display:flex;justify-content:space-between;align-items:center;gap:10px;color:#d4e1eb}.hw-cards small{display:block;color:#b9cbd9}.hw-pending,.hw-alert{color:#ffd078}.hw-ok{color:#8ee0bc}.hw-panel button{margin:4px}.hw-group{margin:18px 0}.hw-result{font-weight:700}#homolog-daily-routes{display:flex;flex-wrap:wrap;align-items:center;gap:14px}';document.head.append(style);
 function schedule(){clearTimeout(timer);timer=setTimeout(()=>{if(location.pathname!==lastPath){lastPath=location.pathname;document.getElementById('homolog-window-editor')?.remove();document.getElementById('homolog-daily-routes')?.remove();}if(attemptedPath!==location.pathname)load();},400);}
 new MutationObserver(schedule).observe(document.documentElement,{childList:true,subtree:true});window.addEventListener('popstate',schedule);schedule();
})();
