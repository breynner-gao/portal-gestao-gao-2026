import fs from 'node:fs';
function change(file,pairs){let text=fs.readFileSync(file,'utf8');for(const [before,after] of pairs){if(!text.includes(before))throw Error('Trecho não encontrado em '+file+': '+before.slice(0,80));text=text.replace(before,after)}fs.writeFileSync(file,text)}
change('laundry-collection-v97.js',[
 [" const done=run.status==='CONCLUIDA',doing=run.status==='EM_COLETA';"," const done=run.status==='CONCLUIDA',doing=run.status==='EM_COLETA';\n if(run.status==='PENDENTE_REVISAO')return{tone:'amber',label:'Pendente de revisão · aguarde supervisor',symbol:'alert',done:false,blocked:true};\n if(run.status==='NAO_REALIZADA')return{tone:'gray',label:'Não realizada · encerrada',symbol:'info',done:false,blocked:true};"],
 ["const action=status.done?'Ver coleta concluída':","const action=status.blocked?'Consultar situação':status.done?'Ver coleta concluída':"],
 ["state.runs.filter(x=>x.status!=='CONCLUIDA').length","state.runs.filter(x=>['PENDENTE','EM_COLETA'].includes(x.status)).length"],
 ["if(r.status==='CONCLUIDA'){openCompletedCollection(r,s);return}","if(r.status==='PENDENTE_REVISAO'){await window.GAOLaundryReviews?.open();return}if(r.status==='NAO_REALIZADA'){notice(r.closure_reason||'Coleta encerrada sem lançamento. Consulte o supervisor.',true);return}if(r.status==='CONCLUIDA'){openCompletedCollection(r,s);return}"]
]);
{
 const file='laundry-collection-v97.js',text=fs.readFileSync(file,'utf8'),start=text.indexOf(' const existing=await get(',text.indexOf('async function syncRuns(')),end=text.indexOf('\n}',start);
 if(start<0||end<0)throw Error('Bloco de criação no navegador não encontrado');
 fs.writeFileSync(file,text.slice(0,start)+' // A rotina do servidor gera as coletas; consultar datas antigas não cria rotas.\n return ss;'+text.slice(end));
}
change('laundry-delivery-v622.js',[
 [" if(statusDone(delivery)||schedule.timing_pending"," if(statusDone(delivery)||delivery?.status==='PENDENTE_REVISAO'||schedule.timing_pending"],
 ["pending=state.schedules.filter(s=>!statusDone(state.deliveries.find(d=>d.schedule_id===s.id)))","pending=state.schedules.filter(s=>{const d=state.deliveries.find(d=>d.schedule_id===s.id);return !statusDone(d)&&d?.status!=='PENDENTE_REVISAO'})"],
 ['${closedSummary(sm)}','${reviewSummary(sm)}${closedSummary(sm)}'],
 [" host.querySelectorAll('[data-not-delivered]')"," host.querySelectorAll('[data-open-review]').forEach(b=>b.onclick=()=>window.GAOLaundryReviews?.open());\n host.querySelectorAll('[data-not-delivered]')"],
 ["function closedSummary(sm){","function reviewSummary(sm){const rows=state.deliveries.filter(d=>d.status==='PENDENTE_REVISAO');return rows.length?'<section class=\"v622-review-list\"><strong>⚠ '+rows.length+' atendimento(s) pendente(s) de revisão</strong>'+rows.map(d=>'<p>'+esc(sm.get(d.sector_id)?.name||'Setor')+' · aguarde o supervisor</p>').join('')+'<button type=\"button\" data-open-review>Consultar revisão</button></section>':''}\nfunction closedSummary(sm){"],
 ["if(statusDone(d))throw Error('Esta rota já foi encerrada. Atualize a fila.');if(d.status!=='EM_ATENDIMENTO')","if(statusDone(d)||d.status==='PENDENTE_REVISAO')throw Error('Esta rota está encerrada ou depende de revisão do supervisor. Atualize a fila.');if(d.status!=='EM_ATENDIMENTO')"]
]);
change('laundry-dashboard-v97.js',[
 ["function routeIsLate(plan,completed,now){if(deliveryWindowLabel(plan)==='Horário pendente')","function routeIsLate(plan,completed,now){if(completed.some(d=>d.status==='PENDENTE_REVISAO'&&d.schedule_id===plan.id&&d.service_date===plan.date)||deliveryWindowLabel(plan)==='Horário pendente')"],
 ["old.after(r);","old.after(r);window.GAOLaundryReviews?.mount(r);"]
]);
change('index.html',[
 ['<link rel="stylesheet" href="/laundry-collection-cards-v1.css?v=2">','<link rel="stylesheet" href="/laundry-collection-cards-v1.css?v=2">\n<link rel="stylesheet" href="/laundry-route-review-v1.css?v=1">'],
 ['data-gao-src="/laundry-delivery-v622.js?v=155"','data-gao-src="/laundry-route-review-v1.js?v=1"></script>\n    <script type="application/gao-auth" data-gao-type="text/javascript" data-gao-src="/laundry-delivery-v622.js?v=156"'],
 ['data-gao-src="/laundry-collection-v97.js?v=109"','data-gao-src="/laundry-collection-v97.js?v=111"'],
 ['data-gao-src="/laundry-dashboard-v97.js?v=110"','data-gao-src="/laundry-dashboard-v97.js?v=111"']
]);
console.log('Bloco A conectado aos módulos atuais, preservando os demais componentes.');
