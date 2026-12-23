import {loadChemicalWeeks,summary} from './chemical-week-dashboard-v1.mjs?v=3';

export function homeIndicators(weeks,records){
 const first=weeks.map(w=>w.start).filter(Boolean).sort()[0];
 const last=weeks.map(w=>w.end).filter(Boolean).sort().at(-1);
 const internal=records.filter(r=>(r.kind||'internal')==='internal'&&first&&last&&r.date>=first&&r.date<=last);
 const measured=internal.filter(r=>!r.auditOnly&&Array.isArray(r.items));
 const sorted=measured.reduce((s,r)=>s+r.sorted,0);
 const waste=measured.reduce((s,r)=>s+r.items.reduce((n,i)=>n+Number(i.weight),0),0);
 return {...summary(weeks),first,last,relave:sorted>0?100*waste/sorted:null,relaveKg:waste,relaveBase:sorted,relavePending:internal.filter(r=>!r.auditOnly&&r.items===null).length};
}
const money=v=>v==null?'—':v.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const number=(v,n=2)=>v==null?'—':v.toLocaleString('pt-BR',{minimumFractionDigits:n,maximumFractionDigits:n});
const date=v=>v?.split('-').reverse().join('/')||'Sem período';
const escape=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export async function mountHomeCards(host){
 if(!window.GAO_HOMOLOG_AUTHENTICATED||!host?.isConnected)return;
 host.textContent='Consultando Químicos e Relave…';
 try{
  const [all,records]=await Promise.all([loadChemicalWeeks(),window.GAO_RELAVE_RECORDS?window.GAO_RELAVE_RECORDS():Promise.reject(Error('Relave indisponível'))]);
  if(!host.isConnected||!window.GAO_HOMOLOG_AUTHENTICATED)return;
  let selection='12';
  function draw(){
   const weeks=selection==='all'?all:selection==='12'?all.slice(-12):all.filter(w=>w.key===selection);
   const d=homeIndicators(weeks,records),period=date(d.first)+' a '+date(d.last);
   const cards=[['CUSTO QUÍMICO TOTAL',money(d.cost),'Banco · '+d.costWeeks+' semanas com custo'],['PRODUÇÃO CRM',number(d.weight)+' kg','Mesmas semanas de Químicos'],['CUSTO MÉDIO CRM',d.rate==null?'—':number(d.rate*100)+' centavos/kg','Meta: 10 centavos/kg · '+d.rateWeeks+' semanas comparáveis'],['RELAVE INTERNO',d.relave==null?'Sem base':number(d.relave)+'%','Meta: até 2,50% · '+number(d.relaveKg)+' kg / '+number(d.relaveBase)+' kg'+(d.relavePending?' · '+d.relavePending+' pendências':'')]];
   host.innerHTML='<label style="grid-column:1/-1">Período dos quatro indicadores <select data-home-period><option value="12">Últimas 12 semanas disponíveis</option><option value="all">Todo o período disponível</option>'+all.map(w=>'<option value="'+escape(w.key)+'">'+escape(w.key)+' · '+date(w.start)+' a '+date(w.end)+'</option>').join('')+'</select></label>'+cards.map(([title,value,detail])=>'<article class="gao-kpi"><small>'+title+'</small><strong>'+value+'</strong><span>'+escape(period)+'</span><br><span>'+escape(detail)+'</span></article>').join('');
   const select=host.querySelector('[data-home-period]');select.value=selection;select.onchange=()=>{selection=select.value;draw();};
  }
  draw();
 }catch(error){if(host.isConnected)host.textContent='Indicadores indisponíveis. Confira sua permissão e a conexão com Químicos e Relave.';}
}
