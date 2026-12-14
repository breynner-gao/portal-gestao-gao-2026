import { renderSewingDailyReport, sewingDailyData } from './sewing-daily-report-v1.mjs?v=2';
import { openReport } from './relave-report-export-v1.mjs?v=2';

const activities={entrada:'Avaliação de entrada',reparo:'Pequenos reparos',remodelagem:'Remodelagem',peca_nova:'Avaliação de peças novas',chipagem:'Chipagem',troca_chip:'Troca de chip',condicao:'Avaliação da condição e descarte',retirada_chip:'Retirada de chip',auditoria:'Auditoria'};
function activityCards(){
 return '<div class="sew-activities" data-activity-cards aria-label="Atividades da costura">'+Object.entries(activities).map(([key,label],index)=>{
  const left=(index%3)*50;
  const top=Math.floor(index/3)*50;
  return '<button type="button" data-sew-activity="'+key+'" aria-haspopup="dialog"><span class="sew-activity-photo" style="--photo-x:'+left+'%;--photo-y:'+top+'%" aria-hidden="true"></span><span class="sew-activity-label">'+escape(label)+'</span><span class="sew-activity-arrow" aria-hidden="true">→</span></button>';
 }).join('')+'</div>';
}
const historicalLabels={'REPARO':'reparo','CHIPAGEM':'chipagem','AUDITORIA':'auditoria','AVALIAÇÃO DESCARTE':'condicao','AVALIAÇÃO PARA LIBERAR PEÇAS NOVAS':'peca_nova','AVALIAÇÃO DE ENTRADA NA COSTURA':'entrada','REMODELAGEM':'remodelagem','RETIRADA DE CHIP':'retirada_chip'};
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const options=values=>values.map(v=>'<option>'+escape(v)+'</option>').join('');
const input=(name,label,type='text',required=false)=>'<label>'+label+'<input name="'+name+'" type="'+type+'" '+(required?'required ':'')+(type==='number'?'min="0" step="1"':'maxlength="160"')+'></label>';
const select=(name,label,values,required=true)=>'<label>'+label+'<select name="'+name+'" '+(required?'required':'')+'><option value="">Selecione</option>'+options(values)+'</select></label>';
const status=['Em execução','Aguardando conferência','Liberada','Precisa de ajuste'];
const reason=['Costura aberta','Rasgo','Desgaste','Medida','Acabamento','Mancha','Outro'];
const repairServices=['Bainha','Costura','Remendo','Troca de componente','Outro'];
const incompleteStatuses=['Em execução','Precisa de ajuste'];
function repairLine(){
 return '<tr><td><select data-repair-defect aria-label="Defeito" required><option value="">Selecione</option>'+options(reason)+'</select></td><td><select data-repair-service aria-label="Serviço realizado" required><option value="">Selecione</option>'+options(repairServices)+'</select></td><td><input data-repair-quantity aria-label="Peças neste serviço" type="number" min="1" max="2147483647" step="1" inputmode="numeric" required></td><td><button type="button" data-remove-repair aria-label="Remover linha de reparo">Remover</button></td></tr>';
}
function repairTable(){
 return '<section class="sew-repair-lines"><h3>Peças por serviço de reparo</h3><p>Para vários serviços, informe as peças em cada linha. Se uma peça recebeu mais de um reparo, conte-a pelo serviço principal.</p><div class="sew-table"><table><thead><tr><th scope="col">Defeito</th><th scope="col">Serviço realizado</th><th scope="col">Peças no serviço</th><th scope="col">Ações</th></tr></thead><tbody data-repair-rows>'+repairLine()+'</tbody></table></div><button type="button" data-add-repair>Adicionar linha de reparo</button></section>';
}
function readRepairLines(container){
 return [...container.querySelectorAll('[data-repair-rows] tr')].map(row=>({
  defect:row.querySelector('[data-repair-defect]').value,
  service:row.querySelector('[data-repair-service]').value,
  quantity:Number(row.querySelector('[data-repair-quantity]').value)
 }));
}
function repairDetails(row){
 if(row.activity!=='reparo')return [];
 if(Array.isArray(row.details?.repairs))return row.details.repairs.filter(line=>repairServices.includes(line?.service)&&Number.isInteger(line.quantity)&&line.quantity>0);
 if(row.details?.repair&&row.quantity>0)return [{defect:row.details.defect,service:row.details.repair,quantity:row.quantity}];
 return [];
}
const table=(heads,body)=>'<div class="sew-table"><table><thead><tr>'+heads.map(x=>'<th scope="col">'+x+'</th>').join('')+'</tr></thead><tbody>'+body.map(row=>'<tr>'+row.map(x=>'<td>'+escape(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
function repairServiceTotals(rows){
 const totals=new Map();
 for(const row of rows){
  if(incompleteStatuses.includes(row.details?.status))continue;
  for(const {service,quantity} of repairDetails(row))totals.set(service,(totals.get(service)||0)+Number(quantity));
 }
 if(!totals.size)return '';
 const lines=[...totals].sort(([a],[b])=>a.localeCompare(b,'pt-BR')).map(([service,qty])=>[service,number(qty)]);
 return '<section><h3>Peças por serviço de reparo</h3>'+table(['Serviço','Peças'],lines)+'</section>';
}
const repairCategories={
 Capote:{label:'Reparo de capote',points:3},
 Privativos:{label:'Reparo de privativos',points:2},
 Lençol:{label:'Reparo de lençol',points:2},
 'Campo cirúrgico':{label:'Reparo de campo cirúrgico',points:2},
 Geral:{label:'Reparo geral',points:2}
};
const activityPoints={entrada:.5,remodelagem:3,peca_nova:.5,chipagem:1,condicao:.5,retirada_chip:1,auditoria:.5};
const discardPoints=.5;
const unitPoints=points=>number(points)+' '+(points===1?'ponto':'pontos')+' por peça';
function repairCategorySelect(){
 return '<label>Categoria para pontuação<select name="repair_group" required><option value="">Selecione</option>'+Object.entries(repairCategories).map(([value,{label,points}])=>'<option value="'+escape(value)+'">'+escape(label+' · '+unitPoints(points))+'</option>').join('')+'</select></label>';
}
function scoringRules(activity){
 if(activity==='reparo')return 'Selecione a categoria para ver a pontuação do reparo.';
 const points=activityPoints[activity];
 const rule=points==null?'Atividade sem pontuação definida.':unitPoints(points)+'.';
 return activity==='condicao'?rule+' Envio para descarte soma '+unitPoints(discardPoints)+' efetivamente enviada.':rule;
}
const fields={
 entrada:()=>select('condition','Condição observada',reason)+select('destination','Encaminhamento',['Reparo','Remodelagem','Avaliar descarte','Outro']),
 reparo:()=>repairCategorySelect()+select('status','Situação',status)+input('previous','Referência do serviço anterior')+input('return_reason','Motivo do retorno')+repairTable(),
 remodelagem:()=>input('original_size','Tamanho original','text',true)+input('change','Alteração realizada','text',true)+input('result_piece','Tipo resultante','text',true)+input('result_size','Tamanho resultante','text',true)+input('result_qty','Quantidade resultante','number',true)+select('status','Situação',status),
 peca_nova:()=>input('supplier','Fornecedor')+input('approved','Aprovadas','number',true)+input('pending','Pendentes','number',true)+input('rejected','Reprovadas','number',true)+select('reason','Motivo da pendência ou reprovação',reason,false)+select('finish','Costuras e acabamento',['Conformes','Com defeitos','Não verificados'])+select('register','Chipagem e cadastro',['Pendentes','Concluídos','Não se aplica'])+input('released','Liberadas para uso','number',true)+input('sample','Identificação da peça ou amostra')+select('method','Método da medição',['Peça plana retangular aberta','Outro formato ou método'],false)+['length','width','weight'].map((k,i)=>'<label>'+['Comprimento (cm)','Largura (cm)','Peso unitário sem embalagem (g)'][i]+'<input type="number" min="0.01" step="any" name="'+k+'"></label>').join('')+'<label>Gramatura (g/m²)<output name="grammage">—</output></label>',
 chipagem:()=>select('reading','Teste de leitura',['Aprovado','Falhou','Não realizado'])+select('register','Cadastro',['Pendente','Concluído']),
 troca_chip:()=>input('piece_ref','Identificação interna da peça','text',true)+input('reason','Motivo da troca','text',true)+select('reading','Teste de leitura',['Aprovado','Falhou','Não realizado'])+select('register','Cadastro',['Pendente','Concluído']),
 condicao:()=>select('condition','Condição observada',reason)+select('recommendation','Recomendação',['Continuar em uso','Reparar','Remodelar','Reavaliar','Recomendar descarte'])+select('decision','Decisão final',['Aguardando decisão','Liberada','Descarte aprovado','Descarte efetivado'])+input('authorizer','Responsável pela autorização')+input('decision_date','Data da decisão','date')+input('discard_sent_qty','Peças efetivamente enviadas para descarte','number'),
 retirada_chip:()=>input('reason','Motivo da retirada','text',true)+input('destination','Destino do chip'),
 auditoria:()=>input('scope','O que foi conferido','text',true)+input('divergence','Divergência encontrada')+input('action','Providência')
};
function grams(d){return d.method==='Peça plana retangular aberta'&&[d.length,d.width,d.weight].every(v=>Number(v)>0)?Number(d.weight)*10000/(Number(d.length)*Number(d.width)):null}
const operatorKey=row=>row.operator_id||'planilha:'+row.responsible;
const number=n=>Number(n).toLocaleString('pt-BR');
const dateNow=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
async function pages(api,table,sort,filter=''){
 const rows=[];
 for(let offset=0;;offset+=500){
  const batch=await api(table,'select=*&order='+sort+'&limit=500&offset='+offset+filter);
  rows.push(...batch);
  if(batch.length<500)return rows;
 }
}
const sewingShare=new Intl.NumberFormat('pt-BR',{style:'percent',maximumFractionDigits:1});
export function sewingScore(row){
 const qty=row.quantity;
 if(qty==null||!Number.isFinite(Number(qty)))return [];
 const activity=row.source_row?historicalLabels[row.activity]:row.activity;
 if(activity==='reparo'&&row.details?.repair_scoring==='pending')return [];
 if((activity==='reparo'||activity==='remodelagem')&&incompleteStatuses.includes(row.details?.status))return [];
 const repairGroup=row.details?.repair_group;
 const legacyCategory=/\bcapotes?\b/i.test(row.piece_type||'')?'Capote':'Geral';
 const repair=activity==='reparo'?(Object.hasOwn(repairCategories,repairGroup)?repairCategories[repairGroup]:repairCategories[repairGroup?'Geral':legacyCategory]):null;
 const weight=repair?.points??activityPoints[activity];
 const scored=weight==null?[]:[[repair?.label??row.label,Number(qty)*weight]];
 const sent=Number(row.details?.discard_sent_qty);
 if(activity==='condicao'&&Number.isInteger(sent)&&sent>0&&sent<=Number(qty))scored.push(['Envio para descarte',sent*discardPoints]);
 return scored;
}
function productionCards(rows,teamRows=rows){
 const teamTotals=new Map();
 for(const row of teamRows){
  for(const [label,points] of sewingScore(row))teamTotals.set(label,(teamTotals.get(label)||0)+points);
 }
 const teamTotal=[...teamTotals.values()].reduce((sum,points)=>sum+points,0);
 const people=new Map();
 for(const row of rows){
  const key=operatorKey(row);
  if(!people.has(key))people.set(key,{name:row.responsible,activities:new Map(),total:0,quantity:0,measured:false});
  const person=people.get(key);
  if(row.quantity!=null)person.quantity+=Number(row.quantity);
  for(const [label,points] of sewingScore(row)){
   person.activities.set(label,(person.activities.get(label)||0)+points);
   person.total+=points;person.measured=true;
  }
 }
 return '<p class="sew-share-note">Participação calculada sobre os pontos da equipe no recorte. Unidades lançadas e pontos de produção têm contagens próprias.</p><div class="sew-production">'+[...people.values()].sort((a,b)=>b.total-a.total||a.name.localeCompare(b.name,'pt-BR')).map(person=>
  '<article><h3>'+escape(person.name)+'</h3><p class="sew-total"><span>Participação nos pontos</span><strong>'+(person.measured&&teamTotal>0?sewingShare.format(person.total/teamTotal):'—')+'</strong><small>'+(person.measured?number(person.total)+' de '+number(teamTotal)+' pontos':'Sem pontuação no recorte')+' · '+number(person.quantity)+' unidades lançadas</small></p><ul>'+[...person.activities].map(([label,points])=>{
    const total=teamTotals.get(label);
    const share=total>0?sewingShare.format(points/total):'—';
    return '<li><span>'+escape(label)+'</span><span class="sew-share"><strong>'+number(points)+' pts</strong><small>'+share+'</small></span></li>';
   }).join('')+'</ul></article>').join('')+'</div>';
}
function openProductionTV(root,loadToday){
 const dialog=document.createElement('dialog');
 dialog.className='sew-tv';
 dialog.innerHTML='<header><div><h2>Produção da Costura</h2><p data-tv-status role="status">Carregando produção…</p></div><div><button type="button" data-tv-full>Tela cheia</button> <button type="button" data-tv-close>Fechar</button></div></header><div data-tv-cards></div><p>Pontos por atividade e unidades lançadas.</p>';
 root.append(dialog);
 const status=dialog.querySelector('[data-tv-status]');
 const cards=dialog.querySelector('[data-tv-cards]');
 async function refresh(){
  if(!dialog.open||!dialog.isConnected){clearInterval(timer);return;}
  const date=dateNow();
  try{
   const rows=await loadToday(date);
   if(!dialog.open||!dialog.isConnected)return;
   cards.innerHTML=rows.length?productionCards(rows):'<p>Nenhum lançamento no dia.</p>';
   status.textContent=date.split('-').reverse().join('/')+' · Atualizado às '+new Date().toLocaleTimeString('pt-BR',{timeZone:'America/Sao_Paulo'});
  }catch{status.textContent='Atualização indisponível. Nova tentativa em até 60 segundos.';}
 }
 dialog.querySelector('[data-tv-close]').onclick=()=>dialog.close();
 const full=dialog.querySelector('[data-tv-full]');
 full.hidden=!dialog.requestFullscreen;
 full.onclick=async()=>{
  try{if(document.fullscreenElement===dialog)await document.exitFullscreen();else await dialog.requestFullscreen();}
  catch{status.textContent='Tela cheia indisponível neste navegador.';}
 };
 const timer=setInterval(refresh,60000);
 dialog.addEventListener('close',()=>{clearInterval(timer);dialog.remove();},{once:true});
 dialog.showModal();
 void refresh();
}
function sewingWeek(date){
 const monday=new Date(date+'T00:00:00Z');
 monday.setUTCDate(monday.getUTCDate()-((monday.getUTCDay()+6)%7));
 const thursday=new Date(monday);
 thursday.setUTCDate(thursday.getUTCDate()+3);
 const year=thursday.getUTCFullYear();
 const week=Math.ceil(((thursday-Date.UTC(year,0,1))/86400000+1)/7);
 return {key:monday.toISOString().slice(0,10),label:'S'+String(week).padStart(2,'0')+' · '+year};
}
const sewingMonth=date=>new Intl.DateTimeFormat('pt-BR',{month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(date+'-01T00:00:00Z'));
const sewingDay=date=>date.split('-').reverse().join('/');
function sewingBuckets(rows,month,week){
 const groups=new Map();
 for(const row of rows){
  const date=row.service_date, iso=sewingWeek(date);
  const [key,label]=!month?[date.slice(0,7),sewingMonth(date.slice(0,7))]:!week?[iso.key,iso.label]:[date,sewingDay(date)];
  const group=groups.get(key)||{key,label,total:0,measured:false};
  if(row.quantity!=null){group.total+=Number(row.quantity);group.measured=true;}
  groups.set(key,group);
 }
 return [...groups.values()].sort((a,b)=>a.key.localeCompare(b.key));
}
function sewingTrend(groups){
 const points=groups.flatMap((g,index)=>g.measured?[[index+.5,g.total]]:[]);
 if(points.length<2)return null;
 const mean=column=>points.reduce((sum,p)=>sum+p[column],0)/points.length;
 const x=mean(0),y=mean(1);
 const slope=points.reduce((sum,p)=>sum+(p[0]-x)*(p[1]-y),0)/points.reduce((sum,p)=>sum+(p[0]-x)**2,0);
 return [points[0][0],points.at(-1)[0]].map(value=>[value,y+slope*(value-x)]);
}
function sewingChart(groups,month,week,day){
 const trend=sewingTrend(groups);
 const max=Math.max(1,...groups.map(g=>g.total),...(trend||[]).map(point=>point[1]));
 const line=trend?'<svg class="sew-trend" viewBox="0 0 '+groups.length+' 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="'+trend.map(([x,y])=>x+','+(100-100*y/max)).join(' ')+'" fill="none" stroke="#ffc078" stroke-width="2" vector-effect="non-scaling-stroke" stroke-dasharray="6 4"/></svg>':'';
 const trail=['Meses',month&&sewingMonth(month),week&&groups.length&&sewingWeek(groups[0].key).label,day&&sewingDay(day)].filter(Boolean);
 return '<section class="sew-chart"><h3>Evolução da produção</h3><p>'+escape(trail.join(' › '))+'</p>'
  +(month?'<button type="button" data-sew-back>← '+(day?'Dias':week?'Semanas':'Meses')+'</button>':'')
  +'<p>'+(day?'Lançamentos do dia abaixo.':!month?'Selecione um mês para ver as semanas ISO.':!week?'Selecione uma semana para ver os dias do mês.':'Selecione um dia para ver os lançamentos.')+'</p>'
  +'<small>Quantidade informada por atividade. Uma peça pode aparecer em mais de uma atividade.</small>'
  +(groups.length?'<p class="sew-chart-legend"><span>■ Quantidade</span>'+(trend?'<span>╌ Tendência linear</span>':'')+'</p><div class="sew-chart-scroll"><div class="sew-column-chart" style="--periods:'+groups.length+';min-width:'+Math.max(0,groups.length*72)+'px">'+line+groups.map(g=>'<button type="button" data-sew-bucket="'+g.key+'" aria-pressed="'+(day===g.key)+'"><span class="sew-column-plot">'+(g.measured?'<span class="sew-column" style="height:'+(100*g.total/max)+'%"></span>':'')+'</span><strong>'+escape(g.label)+'</strong><span>'+(g.measured?number(g.total):'—')+'</span></button>').join('')+'</div></div>':'<p>Nenhum lançamento no recorte.</p>')+'</section>';
}
function productionPeriods(today,scale){
 const start=new Date((scale==='Mês'?today.slice(0,7)+'-01':scale==='Semana ISO'?sewingWeek(today).key:today)+'T00:00:00Z');
 const future=scale==='Dia'?7:scale==='Semana ISO'?4:3;
 return Array.from({length:9+future},(_,i)=>{
  const offset=i-8, date=new Date(start);
  if(scale==='Mês')date.setUTCMonth(date.getUTCMonth()+offset);
  else date.setUTCDate(date.getUTCDate()+offset*(scale==='Semana ISO'?7:1));
  const key=date.toISOString().slice(0,10);
  return {key,offset,label:scale==='Mês'?sewingMonth(key.slice(0,7)):scale==='Semana ISO'?sewingWeek(key).label:sewingDay(key).slice(0,5)};
 });
}
function professionalSeries(rows,periods,scale,today){
 const totals=new Map();
 for(const row of rows){
  if(row.quantity==null||row.service_date>today)continue;
  const date=row.service_date;
  const key=scale==='Mês'?date.slice(0,7)+'-01':scale==='Semana ISO'?sewingWeek(date).key:date;
  totals.set(key,(totals.get(key)||0)+Number(row.quantity));
 }
 const observed=periods.map(period=>({...period,total:totals.get(period.key)||0,measured:totals.has(period.key)&&period.offset<0}));
 const trend=sewingTrend(observed);
 if(!trend)return {observed,trend,forecast:[]};
 const [[x1,y1],[x2,y2]]=trend;
 const forecast=periods.flatMap((period,index)=>period.offset>0?[[index+.5,Math.max(0,Math.round(y1+(y2-y1)*(index+.5-x1)/(x2-x1)))]]:[]);
 return {observed,trend,forecast};
}
export function professionalCharts(rows,scale,today,{report=false}={}){
 const periods=productionPeriods(today,scale);
 const people=new Map();
 for(const row of rows){
  const key=operatorKey(row);
  if(!people.has(key))people.set(key,[]);
  people.get(key).push(row);
 }
 const charts=[...people.values()].sort((a,b)=>a[0].responsible.localeCompare(b[0].responsible,'pt-BR')).flatMap(person=>{
  const {observed,trend,forecast}=professionalSeries(person,periods,scale,today);
  if(!observed.some(g=>g.total||g.measured))return [];
  const max=Math.max(1,...observed.map(g=>g.total),...forecast.map(p=>p[1]),...(trend||[]).map(p=>p[1]));
  const polyline=(points,color,dash='')=>'<polyline points="'+points.map(([x,y])=>x+','+(100-100*Math.max(0,y)/max)).join(' ')+'" fill="none" stroke="'+color+'" stroke-width="2" vector-effect="non-scaling-stroke" '+dash+'/>';
  const lines=trend?polyline(trend,'#77dfbf')+polyline([trend.at(-1),...forecast],'#ffc078','stroke-dasharray="6 4"'):'';
  const projected=new Map(forecast.map(([x,value])=>[Math.floor(x),value]));
  return '<article class="sew-chart"><h4>'+escape(person[0].responsible)+'</h4><div class="sew-chart-scroll"><div class="sew-column-chart sew-professional-chart" style="--periods:'+periods.length+(report?'':';min-width:'+periods.length*60+'px')+'">'+(lines?'<svg class="sew-trend" viewBox="0 0 '+periods.length+' 100" preserveAspectRatio="none" aria-hidden="true">'+lines+'</svg>':'')+observed.map((g,index)=>{
   const value=g.offset>0?projected.get(index):g.total|| (g.measured?0:null);
   return '<div class="sew-professional-period"><span class="sew-column-plot">'+(value!=null&&g.offset<=0?'<span class="sew-column" style="height:'+(100*value/max)+'%"></span>':'')+'</span><strong>'+escape(g.label)+(g.offset===0?'*':'')+'</strong><span class="'+(g.offset>0?'sew-projected':'')+'">'+(value==null?'—':number(value))+'</span></div>';
  }).join('')+'</div></div>'+(trend?'':'<p>Sem projeção. São necessários pelo menos dois períodos encerrados com quantidade registrada.</p>')+'</article>';
 });
 return '<section class="sew-professional-section"><h3>Produção por funcionária · '+escape(scale)+'</h3><p class="sew-chart-legend"><span>■ Registrado</span><span style="color:#77dfbf">━ Tendência</span><span style="color:#ffc078">╌ Projeção</span></p><p><small>* Período atual parcial. Projeção linear baseada nos oito períodos anteriores, usando os períodos encerrados com registros. Dias sem lançamento ficam sem valor. A previsão não considera escala ou feriados.</small></p>'+(charts.join('')||'<p>Sem produção registrada nas datas exibidas.</p>')+'</section>';
}
function renderPanel(root,rows,manage,{repairsOnly=false,canCorrect=()=>false,edit,archive,title}={}){
 const people=[...new Map(rows.map(row=>[operatorKey(row),row.responsible]))].sort((a,b)=>a[1].localeCompare(b[1],'pt-BR'));
 const personFilter='<label>Profissional<select name="person"><option value="">'+(repairsOnly?'Todas':'Selecione')+'</option>'+people.map(([key,name])=>'<option value="'+escape(key)+'">'+escape(name)+'</option>').join('')+'</select></label>';
 root.innerHTML='<h2>'+(title??(repairsOnly?'Reparos por profissional':manage?'Painel da Costura':'Meus lançamentos'))+'</h2><form class="sew-grid">'+input('from','De','date')+input('to','Até','date')+personFilter+(repairsOnly?'':select('activity','Atividade',Object.values(activities),false))+select('piece','Tipo de peça',[...new Set(rows.map(r=>r.piece_type).filter(Boolean))].sort(),false)+input('customer','Cliente')+input('lot','Lote')+select('period','Agrupar por',['Dia','Mês'],false)+(manage?select('forecast','Visão por funcionária',['Dia','Semana ISO','Mês'],false):'')+'</form><p role="status" data-sew-correction-status></p><div data-results></div>';
 const form=root.querySelector('form'), result=root.querySelector('[data-results]');
 const feedback=root.querySelector('[data-sew-correction-status]');
 const change=(record,id,message)=>{
  rows=rows.flatMap(row=>row.id!==id||row.source_row?[row]:record?[record]:[]);
  const piece=form.elements.piece;
  const selected=piece.value;
  piece.innerHTML='<option value="">Selecione</option>'+options([...new Set(rows.map(row=>row.piece_type).filter(Boolean))].sort());
  if(Array.from(piece.options).some(option=>option.value===selected))piece.value=selected;
  update(id);
  feedback.textContent=message;
  (result.querySelector('[data-reopen-correction] > summary')||result.querySelector('[data-records-title]'))?.focus();
 };
 if(manage)form.elements.forecast.value='Dia';
 let month='',week='',day='';
 function update(activeId){
  const f=Object.fromEntries(new FormData(form));
  const matching=rows.filter(r=>(!f.from||r.service_date>=f.from)&&(!f.to||r.service_date<=f.to)&&(!f.activity||r.label===f.activity)&&(!f.piece||r.piece_type===f.piece)&&(!f.customer||r.customer?.toLowerCase().includes(f.customer.toLowerCase()))&&(!f.lot||r.lot?.toLowerCase().includes(f.lot.toLowerCase())));
  const chartRows=matching.filter(r=>!f.person||operatorKey(r)===f.person).filter(r=>(!month||r.service_date.startsWith(month))&&(!week||sewingWeek(r.service_date).key===week));
  const filtered=day?chartRows.filter(r=>r.service_date===day):chartRows;
  const groups=new Map();
  for(const r of filtered){
   const parts=[f.period==='Dia'?r.service_date:r.service_date.slice(0,7),r.responsible,r.label];
   const key=JSON.stringify([parts[0],operatorKey(r),parts[2]]), group=groups.get(key)||[...parts,0,0,0];
   group[3]++;if(r.quantity!=null)group[4]+=r.quantity;else group[5]++;
   groups.set(key,group);
  }
  result.innerHTML=(manage?sewingChart(sewingBuckets(chartRows,month,week),month,week,day):'')+(manage&&filtered.length?productionCards(filtered,matching.filter(r=>(!month||r.service_date.startsWith(month))&&(!week||sewingWeek(r.service_date).key===week)&&(!day||r.service_date===day))):'')+(manage?professionalCharts(matching.filter(r=>!f.person||operatorKey(r)===f.person),f.forecast||'Dia',dateNow()):'')+'<p>'+number(filtered.length)+' lançamentos no recorte. Quantidades são comparáveis dentro da mesma atividade. Uma peça pode passar por vários serviços.</p>'+table(['Período','Profissional','Atividade','Lançamentos','Quantidade informada','Sem quantidade em peças'],[...groups.values()].map(g=>[...g.slice(0,4),number(g[4]),g[5]]))+repairServiceTotals(filtered)+'<h3 data-records-title tabindex="-1">Lançamentos</h3><p>O histórico da planilha conserva as quantidades e descrições originais. O tipo de peça aparece quando foi informado.</p><div data-records></div>';
  result.querySelector('[data-sew-back]')?.addEventListener('click',()=>{if(day)day='';else if(week)week='';else month='';update();result.querySelector('[data-sew-back], [data-sew-bucket]')?.focus();});
  result.querySelectorAll('[data-sew-bucket]').forEach(button=>button.addEventListener('click',()=>{const key=button.dataset.sewBucket;if(!month)month=key;else if(!week)week=key;else day=key;update();if(day){const title=result.querySelector('[data-records-title]');title?.focus();title?.scrollIntoView({block:'start'});}else result.querySelector('[data-sew-bucket], [data-sew-back]')?.focus();}));
  const records=result.querySelector('[data-records]');
  for(const r of filtered){
   const details=document.createElement('details'), title=document.createElement('summary');
   title.textContent=[r.service_date,r.responsible,r.label,r.piece_type,r.quantity??r.source_quantity].filter(v=>v!=null&&v!=='').join(' · ');
   const metadata=document.createElement('p');metadata.textContent=(r.source_row?'Planilha · linha '+r.source_row+' · carimbo '+r.recorded_local+' · nome na planilha '+r.imported_name:'Portal · '+r.id+' · lançado em '+new Date(r.created_at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}))+[r.customer,r.lot].filter(Boolean).map(v=>' · '+v).join('');
   const body=document.createElement('p');
   const labels={repair_group:'Categoria para pontuação',discard_sent_qty:'Peças enviadas para descarte',condition:'Condição',destination:'Encaminhamento',defect:'Defeito',repair:'Reparo',status:'Situação',previous:'Referência anterior',return_reason:'Motivo do retorno',original_size:'Tamanho original',change:'Alteração',result_piece:'Peça resultante',result_size:'Tamanho resultante',result_qty:'Quantidade resultante',supplier:'Fornecedor',approved:'Aprovadas',pending:'Pendentes',rejected:'Reprovadas',reason:'Motivo',finish:'Costura e acabamento',register:'Cadastro',released:'Liberadas',sample:'Amostra',method:'Método',length:'Comprimento (cm)',width:'Largura (cm)',weight:'Peso (g)',grammage:'Gramatura (g/m²)',reading:'Leitura',piece_ref:'Peça',recommendation:'Recomendação',decision:'Decisão',authorizer:'Autorizador',decision_date:'Data da decisão',scope:'Conferência',divergence:'Divergência',action:'Providência',notes:'Observações'};
   body.textContent=Object.entries(r.details||{}).filter(([key])=>key!=='repairs').map(([k,v])=>(labels[k]||k)+': '+v).join(' · ');
   details.append(title,metadata,body);
   if(Array.isArray(r.details?.repairs))details.insertAdjacentHTML('beforeend',table(['Defeito','Serviço realizado','Peças'],repairDetails(r).map(({defect,service,quantity})=>[defect,service,number(quantity)])));
   if(activeId===r.id&&!r.source_row){details.open=true;details.dataset.reopenCorrection='';}
   if(canCorrect(r)){
    const actions=document.createElement('div');actions.className='sew-entry-actions';
    const editButton=document.createElement('button');editButton.type='button';editButton.textContent='Editar lançamento';
    const archiveButton=document.createElement('button');archiveButton.type='button';archiveButton.textContent='Excluir lançamento';
    editButton.onclick=()=>edit(r,editButton,record=>change(record,r.id,'Lançamento atualizado.'));
    archiveButton.onclick=async()=>{
     if(!window.confirm('Excluir o lançamento de '+r.piece_type+' de '+r.service_date.split('-').reverse().join('/')+'? Ele sairá dos painéis e relatórios.'))return;
     archiveButton.disabled=editButton.disabled=true;
     feedback.textContent='Excluindo lançamento…';
     try{await archive(r);change(null,r.id,'Lançamento excluído.');}
     catch(error){feedback.textContent=correctionError(error,'Não foi possível confirmar a exclusão.');}
     finally{archiveButton.disabled=editButton.disabled=false;}
    };
    actions.append(editButton,archiveButton);details.append(actions);
   }
   records.append(details);
  }
 }
 form.addEventListener('input',()=>{month='';week='';day='';update();});update();
}
function correctionError(error,fallback){
 try{return JSON.parse(error.message).message||fallback;}
 catch{return fallback;}
}
const activityStyles=`
.sew [data-content] [hidden]{display:none}
.sew-activities{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin:18px 0}
.sew .sew-activities button{display:grid;grid-template-columns:clamp(58px,6vw,86px) minmax(0,1fr) auto;align-items:center;gap:12px;min-width:0;min-height:112px;padding:13px;text-align:left;white-space:normal;color:#102f43;background:linear-gradient(130deg,#f4fbfc,#eaf6f7);border:1px solid #c6e5e9;border-radius:16px;box-shadow:0 3px 12px #071f3014;font-size:1rem;line-height:1.3;font-weight:750;cursor:pointer;transition:transform .16s,border-color .16s,box-shadow .16s}
.sew .sew-activities button:hover{transform:translateY(-2px);border-color:#78b9d0;box-shadow:0 8px 20px #071f3033}
.sew .sew-activities button:focus-visible{outline:2px solid #8ed5fa;outline-offset:3px}
.sew-activity-photo{display:block;width:100%;aspect-ratio:1;border-radius:12px;background-color:#e8f6f5;background-image:url('/assets/costura/atividades-v2.webp');background-size:300% 300%;background-position:var(--photo-x) var(--photo-y);background-repeat:no-repeat}
.sew-activity-label{overflow-wrap:anywhere}
.sew-activity-arrow{color:#176686;font-size:1.16rem}
.sew-entry-dialog{inset:0;margin:auto;width:min(920px,calc(100% - 24px));max-width:none;max-height:calc(100dvh - 24px);padding:0;overflow:auto;overscroll-behavior:contain;color:#eef4ff;background:#172431;border:1px solid #405d75;border-radius:20px;box-shadow:0 26px 90px #0009}
.sew-entry-dialog[open]{animation:sew-dialog-in .2s ease-out}
.sew-entry-dialog::backdrop{background:#060f1ac2;backdrop-filter:blur(3px)}
.sew-entry-dialog form{margin:0;padding:0 22px 22px}
.sew-activity-heading{position:sticky;top:0;z-index:2;display:flex;justify-content:space-between;align-items:center;gap:16px;margin:0 -22px 16px;padding:16px 22px;background:#172431;border:0;border-bottom:1px solid #40566e}
.sew-activity-heading h3{margin:0;color:inherit;font-size:clamp(1.1rem,3vw,1.45rem);line-height:1.25}
.sew-activity-heading button{flex:none;padding:8px 12px;border-radius:10px}
.sew-entry-dialog .sew-grid label{color:#d0e1f0}
.sew-entry-dialog input,.sew-entry-dialog select{box-sizing:border-box}
.sew-entry-dialog .sew-entry-notes label{display:grid;gap:6px;color:#d0e1f0}
.sew-entry-actions{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-top:16px}
.sew-entry-actions p{margin:0}
@keyframes sew-dialog-in{from{opacity:0;transform:translateY(10px) scale(.98)}to{opacity:1;transform:none}}
@media(max-width:1250px){.sew-activities{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media(max-width:840px){.sew-activities{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:480px){.sew-activities{grid-template-columns:minmax(0,1fr);gap:10px}.sew .sew-activities button{min-height:80px;padding:10px}.sew-entry-dialog form{padding:0 14px 16px}.sew-activity-heading{margin:0 -14px 14px;padding:12px 14px}}
@media(prefers-reduced-motion:reduce){.sew .sew-activities button{transition:none}.sew-entry-dialog[open]{animation:none}}
`;
export function repairTeamRows(rows,names){
 const team=new Set(['cleice','ivone']);
 const ids=new Set([...names].filter(([,name])=>team.has(name.trim().toLocaleLowerCase('pt-BR').split(/\s+/)[0])).map(([id])=>id));
 return rows.filter(row=>ids.has(row.operator_id)&&(row.activity==='reparo'||historicalLabels[row.activity]==='reparo'));
}

export async function mountSewing(host,api,{repairsOnly=false,launch=false}={}){
 host.innerHTML='<style>'+activityStyles+'.sew-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr));gap:12px;margin:12px 0}.sew-grid [hidden]{display:none!important}.sew-grid label,.sew-grid [data-piece-quantity]{display:grid;gap:5px;align-content:start}#q142 .sew [data-piece-quantity] [hidden]{display:none}.sew-grid input,.sew-grid select{min-width:0;width:100%;padding:8px}.sew-table{overflow:auto}.sew-repair-lines{grid-column:1/-1;min-width:0}.sew-repair-lines table{min-width:530px}.sew-repair-lines td:nth-child(3){width:100px}.sew-repair-lines [data-add-repair]{margin-top:10px}.sew-table table{width:100%;border-collapse:collapse}.sew-table th,.sew-table td{text-align:left;padding:8px;border-bottom:1px solid #b8c8d7}#q142 .sew details{padding:8px 0;border-bottom:1px solid #b8c8d7}#q142 .sew output{display:block;padding:8px}.sew-production{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:12px;margin:12px 0}.sew-production article{background:#192632;border:1px solid #40566e;border-radius:12px;padding:14px;color:#eef4ff}.sew-production h3{margin:0 0 10px;color:#eef4ff}.sew-production ul{list-style:none;margin:0;padding:0}.sew-production li{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:6px 0;border-top:1px solid #304054}.sew-production strong{color:#8ed5fa}.sew-share{display:grid;text-align:right;gap:3px}.sew-share small{color:#c0dbef;white-space:nowrap}.sew-share-note{color:#aec2d8}.sew-total{display:grid;gap:3px;margin:0 0 12px}.sew-total strong{font-size:1.5em}.sew-total small{color:#aec2d8}.sew-tv{width:min(96vw,1500px);max-width:none;max-height:96vh;padding:24px;border:1px solid #40566e;border-radius:14px;background:#111820;color:#eef4ff;font-size:clamp(16px,1.6vw,28px);overflow:auto}.sew-tv:fullscreen{width:100%;height:100%;max-height:none}.sew-tv::backdrop{background:#000b}.sew-tv header{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;flex-wrap:wrap;background:transparent;border:0}.sew-tv h2{color:#eef4ff;margin:0}.sew-tv button{background:#192632;color:#eef4ff}.sew-chart{border:1px solid #40566e;border-radius:12px;padding:14px;margin:12px 0}.sew-chart h3{color:#eef4ff;margin-top:0}.sew-chart-legend{display:flex;gap:16px;flex-wrap:wrap}.sew-chart-legend span:first-child{color:#8ed5fa}.sew-chart-legend span:nth-child(2){color:#ffc078}.sew-chart-scroll{overflow-x:auto}.sew-column-chart{display:grid;grid-template-columns:repeat(var(--periods),minmax(0,1fr));position:relative;--plot-height:clamp(145px,24vh,235px)}.sew-column-chart button{display:grid;grid-template-rows:var(--plot-height) auto auto;align-content:start;gap:4px;padding:0 4px 8px;background:transparent;color:#eef4ff;border:0;border-radius:0;min-width:0;overflow-wrap:anywhere}.sew-column-chart button:hover,.sew-column-chart button:focus-visible,.sew-column-chart button[aria-pressed=true]{background:#253746;outline:1px solid #8ed5fa;outline-offset:-1px}.sew-column-plot{display:flex;align-items:end;justify-content:center;border-bottom:1px solid #40566e}.sew-column{display:block;width:68%;max-width:72px;border-radius:4px 4px 0 0;background:#5bacec}.sew-trend{position:absolute;top:0;left:0;width:100%;height:var(--plot-height);pointer-events:none;z-index:1;overflow:hidden}.sew-professional-chart{--plot-height:140px}.sew-professional-period{display:grid;grid-template-rows:var(--plot-height) auto auto;gap:4px;text-align:center;font-size:.82rem;overflow-wrap:anywhere}.sew-projected{color:#ffc078}.sew-chart h4{color:#eef4ff}</style><div class="q142-card sew">'+(repairsOnly?'<h1>Costura de reparo</h1><p>Cleice e Ivone · lançamentos do Portal e histórico vinculado da planilha</p>':'<a href="/#qualidade">← Qualidade</a><h1>Costura</h1>')+'<p role="status">Verificando acesso…</p></div>';
 const root=host.querySelector('.sew'), message=root.querySelector('[role=status]');
 try{
  await window.GAO_AUTH_READY;
  const access=await api('rpc/quality_sewing_access');
  if(!access.write&&!access.manage){message.textContent='Acesso à Costura não concedido.';return;}
  const session=await window.GAO_AUTH_READY;
  const user=(window.GAO_AUTH_SESSION||session).user;
  const names=new Map();
  const refreshNames=async()=>{
   const operators=await api('rpc/quality_sewing_operators');
   for(const {id,label} of operators) names.set(id,label);
  };
  await refreshNames();
  const identity=names.get(user.id)||'Usuário conectado';
  root.insertAdjacentHTML('beforeend','<nav class="q142-tabs" aria-label="Costura">'+
   (access.write?'<button type="button" data-repair-entry>Lançar reparo</button><button type="button" data-entry>Outras atividades</button><button type="button" data-mine>Meus lançamentos</button>':'')+
   (access.manage_entries?'<button type="button" data-team-entries>Lançamentos da equipe</button>':'')+
   (access.manage?'<button type="button" data-panel>Painel</button><button type="button" data-daily-report>Relatório diário</button><button type="button" data-tv>Modo TV</button>':'')+
   '</nav><section data-content></section>');
  const content=root.querySelector('[data-content]');
  message.textContent='';
  const labelCurrent=r=>({...r,responsible:names.get(r.operator_id)||(r.operator_id===user.id?identity:'Profissional não identificado'),label:activities[r.activity]||r.activity});
  root.querySelector('[data-tv]')?.addEventListener('click',()=>openProductionTV(root,async date=>{
   const rows=await pages(api,'quality_sewing_entries','service_date.desc,id.asc','&service_date=eq.'+encodeURIComponent(date));
   await refreshNames();
   return rows.map(labelCurrent);
  }));
  async function loadPanelRows(from, through, {mine=false, repairs=repairsOnly, includeHistory=true}={}){
   const filter=from?'&service_date=gte.'+encodeURIComponent(from)+'&service_date=lte.'+encodeURIComponent(through):'';
   const [current,history,links]=await Promise.all([
    pages(api,'quality_sewing_entries','service_date.desc,id.asc',filter+(repairs?'&activity=eq.reparo':'')+(mine?'&operator_id=eq.'+encodeURIComponent(user.id):'')),
    access.manage&&!mine&&includeHistory?pages(api,'quality_sewing_history','service_date.desc,source_row.asc',filter+(repairs?'&activity=eq.REPARO':'')):[],
    access.manage&&!mine&&includeHistory?pages(api,'quality_sewing_history_operator_links','imported_name.asc'):[]
   ]);
   await refreshNames();
   const importedOperators=new Map(links.map(link=>[link.imported_name,link.operator_id]));
   const imported=history.map(row=>{
    const operator_id=importedOperators.get(row.responsible.trim().toLocaleUpperCase('pt-BR'));
    return {...row,operator_id,imported_name:row.responsible,responsible:names.get(operator_id)||row.responsible,label:activities[historicalLabels[row.activity]]||row.activity};
   });
   return [...current.map(labelCurrent),...imported].sort((a,b)=>b.service_date.localeCompare(a.service_date));
  }
  const correct=(row,action,record=null)=>api('rpc/quality_sewing_correct_entry','',{method:'POST',
   body:{p_id:row.id,p_revision:row.revision,p_action:action,p_record:record}});
  const corrections={
   canCorrect:row=>!row.source_row&&Number.isInteger(row.revision)&&(access.manage_entries||access.write&&row.operator_id===user.id),
   edit:(row,opener,done)=>entry(row,opener,saved=>done(labelCurrent(saved))),
   archive:row=>correct(row,'archive')
  };
  let screen=0;
  const panel=async()=>{
   const version=++screen;content.textContent='Carregando lançamentos…';
   try{
    const rows=await loadPanelRows();
    if(version===screen)renderPanel(content,repairsOnly?repairTeamRows(rows,names):rows,access.manage,{repairsOnly,...corrections});
   }catch{if(version===screen)content.textContent=repairsOnly?'Não foi possível carregar os reparos. Atualize a página para tentar novamente.':'Não foi possível carregar os lançamentos. Clique no painel para tentar novamente.';}
  };

  const persist=(id,record)=>api('quality_sewing_entries','on_conflict=id',{method:'POST',prefer:'resolution=ignore-duplicates,return=minimal',body:{id,...record}});
  const dailyReport=()=>{
   ++screen;
   content.innerHTML='<h2>Relatório diário da Costura</h2><form class="sew-grid">'+
    input('service_date','Data do serviço','date',true)+
    '<div class="sew-entry-actions"><button class="q142-btn q142-primary" type="submit">Emitir relatório</button></div></form><p role="status"></p>';
   const form=content.querySelector('form'), status=content.querySelector('[role=status]');
   const submit=form.querySelector('button');
   const field=form.elements.service_date;
   field.value=field.max=dateNow();
   form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(submit.disabled||!field.checkValidity())return;
    const day=field.value;
    const page=window.open('','_blank');
    if(!page){status.textContent='Permita pop-ups para abrir o relatório.';return;}
    page.opener=null;
    page.document.title='Relatório diário da Costura';
    page.document.body.textContent='Carregando relatório…';
    submit.disabled=true;
    status.textContent='Carregando lançamentos da data selecionada…';
    try{
     const from=productionPeriods(day,'Semana ISO')[0].key;
     const rows=await loadPanelRows(from,day,{repairs:false});
     const data=sewingDailyData(rows,day,sewingScore,operatorKey);
     const charts=['Dia','Semana ISO'].map(scale=>professionalCharts(rows,scale,day,{report:true})).join('');
     const logo=getComputedStyle(document.documentElement).getPropertyValue('--liquid-logo')
      .match(/data:image\/(?:png|webp);base64,[A-Za-z0-9+/=]+/)?.[0];
     if(!page.closed)openReport(renderSewingDailyReport(data,day,logo,charts),'gao-costura-'+day,{page,orientation:'landscape'});
     status.textContent='';
    }catch{
     if(!page.closed)page.close();
     status.textContent='Não foi possível emitir o relatório. Tente novamente.';
    }finally{submit.disabled=false;}
   });
  };
  const entry=(editing=null,editOpener=null,edited=null)=>{
   if(!editing)++screen;
   const entryContent=editing?document.createElement('div'):content;
   entryContent.innerHTML='<h2>Lançar serviço</h2><p>Responsável: '+escape(identity)+'</p>'+activityCards()+'<p role="status" data-entry-feedback></p><dialog class="sew-entry-dialog" aria-labelledby="sew-activity-title"><form><header class="sew-activity-heading"><h3 id="sew-activity-title" data-activity-title tabindex="-1"></h3><button type="button" class="q142-btn" data-close-entry>Fechar</button></header><input type="hidden" name="activity"><div class="sew-grid">'+input('service_date','Data do serviço','date',true)+input('piece_type','Tipo de peça','text',true)+'<div data-piece-quantity><label for="sew-piece-quantity">Quantidade de peças</label><input id="sew-piece-quantity" name="quantity" type="number" min="1" max="2147483647" step="1" inputmode="numeric" required><output id="sew-piece-total" aria-live="polite" hidden></output></div>'+input('lot','Lote ou referência da entrada')+input('customer','Cliente ou origem')+'</div><div class="sew-grid" data-fields></div><p class="sew-share-note" data-score aria-live="polite" hidden></p><div class="sew-entry-notes">'+input('notes','Observações')+'</div><div class="sew-entry-actions"><button class="q142-btn q142-primary" type="submit">Salvar lançamento</button><p role="status"></p></div></form></dialog>';
   const dialog=entryContent.querySelector('.sew-entry-dialog');
   if(editing)content.append(dialog);
   const form=dialog.querySelector('form'), feedback=form.querySelector('[role=status]'), detail=form.querySelector('[data-fields]');
   const closeEntry=form.querySelector('[data-close-entry]');
   const submit=form.querySelector('[type="submit"]');
   form.elements.service_date.value=dateNow();
   const cards=entryContent.querySelector('[data-activity-cards]');
   const activityField=form.elements.activity;
   const heading=form.querySelector('[data-activity-title]');
   const entryFeedback=entryContent.querySelector('[data-entry-feedback]');
   const score=form.querySelector('[data-score]');
   const quantityField=form.elements.quantity;
   const quantityLabel=quantityField.previousElementSibling;
   const quantityTotal=quantityField.nextElementSibling;
   const updatePreview=(event)=>{
    const activity=activityField.value;
    const isRepair=activity==='reparo';
    const firstRepairQuantity=detail.querySelector('[data-repair-quantity]');
    if(isRepair&&event?.target===quantityField)firstRepairQuantity.value=quantityField.value;
    const lines=readRepairLines(detail);
    const multipleRepairs=isRepair&&lines.length>1;
    const quantity=isRepair?lines.reduce((sum,line)=>sum+line.quantity,0):quantityField.value;
    if(isRepair){
     const firstQuantity=firstRepairQuantity.value;
     if(!multipleRepairs&&quantityField.value!==firstQuantity)quantityField.value=firstQuantity;
     detail.querySelector('[data-remove-repair]').disabled=!multipleRepairs;
    }
    quantityField.hidden=quantityField.disabled=multipleRepairs;
    quantityTotal.hidden=!multipleRepairs;
    quantityLabel.htmlFor=multipleRepairs?quantityTotal.id:quantityField.id;
    quantityLabel.textContent=multipleRepairs?'Total de peças (soma dos serviços)':'Quantidade de peças';
    if(multipleRepairs)quantityTotal.value=number(quantity);
    const {piece_type,...details}=Object.fromEntries(new FormData(form));
    const gramsOutput=detail.querySelector('[name="grammage"]');
    if(gramsOutput){
     const g=grams(details);
     gramsOutput.value=g===null?'—':g.toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1});
    }
    score.hidden=!activity;
    if(!activity){score.textContent='';return;}
    const selectedRepair=activity==='reparo'&&Object.hasOwn(repairCategories,details.repair_group)?repairCategories[details.repair_group]:null;
    const rule=selectedRepair?unitPoints(selectedRepair.points)+'.':scoringRules(activity);
    const awaitingStatus=['reparo','remodelagem'].includes(activity)&&!details.status;
    const hasRepairDetails=lines.every(({defect,service,quantity})=>defect&&service&&Number.isInteger(quantity)&&quantity>0);
    const canPreview=Number(quantity)>0&&!awaitingStatus&&(activity!=='reparo'||(selectedRepair&&hasRepairDetails));
    const preview=canPreview?sewingScore({activity,piece_type,quantity,details}):[];
    const total=preview.reduce((sum,[,points])=>sum+points,0);
    const result=canPreview&&activity!=='troca_chip'?' Pontuação do lançamento: '+number(total)+' '+(total===1?'ponto':'pontos')+'.':'';
    score.textContent=rule+result;
   };
   let opener=editOpener;
   closeEntry.addEventListener('click',()=>dialog.close());
   dialog.addEventListener('cancel',event=>{if(submit.disabled)event.preventDefault();});
   dialog.addEventListener('close',()=>{if(editing)dialog.remove();if(opener?.isConnected)opener.focus();});
   cards.addEventListener('click',event=>{
    const card=event.target.closest('[data-sew-activity]');
    if(!card)return;
    const activity=card.dataset.sewActivity;
    if(activityField.value!==activity){
     if(activityField.value==='reparo'||activity==='reparo')quantityField.value='';
     activityField.value=activity;
     detail.innerHTML=fields[activity]();
    }
    heading.textContent=activities[activity];
    entryFeedback.textContent='';
    feedback.textContent='';
    opener=card;
    updatePreview();
    dialog.showModal();
    heading.focus();
   });
   if(editing){
    activityField.value=editing.activity;
    detail.innerHTML=fields[editing.activity]();
    const values={...editing.details,service_date:editing.service_date,piece_type:editing.piece_type,
     quantity:editing.quantity,lot:editing.lot,customer:editing.customer};
    for(const [key,value] of Object.entries(values)){
     const field=form.elements.namedItem(key);
     if(!field||field.tagName==='OUTPUT'||value==null)continue;
     if(field.tagName==='SELECT'&&value&&!Array.from(field.options).some(option=>option.value===String(value))){
      field.add(new Option(String(value),String(value)));
     }
     field.value=value;
    }
    if(editing.activity==='reparo'){
     const canOmitDefect=editing.details?.repair_scoring==='pending';
     if(canOmitDefect)form.elements.repair_group.required=false;
     const lines=repairDetails(editing);
     const rows=detail.querySelector('[data-repair-rows]');
     rows.innerHTML=repairLine().repeat(Math.max(1,lines.length));
     Array.from(rows.children).forEach((row,index)=>{
      const line=lines[index];
      const defect=row.querySelector('[data-repair-defect]');
      defect.required=!canOmitDefect;
      if(line){
       defect.value=line.defect||'';
       row.querySelector('[data-repair-service]').value=line.service;
      }
      row.querySelector('[data-repair-quantity]').value=line?.quantity??editing.quantity;
     });
     if(canOmitDefect)detail.insertAdjacentHTML('beforeend',input('other_service','Descrição de outro serviço'));
     if(form.elements.other_service)form.elements.other_service.value=editing.details.other_service||'';
    }
    form.elements.piece_type.maxLength=120;
    submit.textContent='Salvar alterações';
    heading.textContent='Editar · '+activities[editing.activity];
    updatePreview();
    dialog.showModal();
    heading.focus();
   }
   detail.addEventListener('click',event=>{
    if(event.target.closest('[data-add-repair]')){
     const rows=detail.querySelector('[data-repair-rows]');
     const line=rows.firstElementChild.cloneNode(true);
     for(const field of line.querySelectorAll('select,input'))field.value='';
     line.querySelector('[data-remove-repair]').disabled=false;
     rows.append(line);
     line.querySelector('select').focus();
    }
    const remove=event.target.closest('[data-remove-repair]');
    if(remove){
     const row=remove.closest('tr');
     const neighbor=row.nextElementSibling||row.previousElementSibling;
     if(!neighbor)return;
     row.remove();
     neighbor.querySelector('select').focus();
    }
    updatePreview();
   });
   form.addEventListener('input',updatePreview);
   let id=crypto.randomUUID();
   let previousPayload;
   form.onsubmit=async e=>{
    e.preventDefault();
    if(submit.disabled)return;
    const data=Object.fromEntries(new FormData(form));
    const {service_date,activity,piece_type,quantity,lot,customer,...d}=data;
    let qty=Number(quantity);let error='';
    if(activity==='reparo'){
     const repairs=readRepairLines(detail);
     qty=repairs.reduce((sum,line)=>sum+line.quantity,0);
     const optionalDefect=editing?.details?.repair_scoring==='pending';
     if(!repairs.length||repairs.some(({defect,service,quantity})=>(!optionalDefect&&!reason.includes(defect))||!repairServices.includes(service)||!Number.isInteger(quantity)||quantity<1)||qty>2147483647){
      error='Confira o serviço e a quantidade inteira de cada linha de reparo.';
     }else if(optionalDefect&&repairs.some(line=>line.service==='Outro')&&!d.other_service?.trim()){
      error='Descreva o outro serviço realizado.';
     }else{
      d.repairs=repairs.map(line=>({...line,defect:line.defect||null}));
      if(optionalDefect&&!repairs.some(line=>line.service==='Outro'))d.other_service='';
     }
    }
    if(activity==='peca_nova'){
     if(Number(d.approved)+Number(d.pending)+Number(d.rejected)!==qty)error='Aprovadas, pendentes e reprovadas devem somar a quantidade avaliada.';
     else if((Number(d.pending)||Number(d.rejected))&&!d.reason)error='Selecione o motivo da pendência ou reprovação.';
     else if(Number(d.released)>Number(d.approved)||(Number(d.released)>0&&d.register==='Pendentes'))error='Libere apenas peças aprovadas com chipagem e cadastro concluídos ou dispensados.';
     else if((d.length||d.width||d.weight)&&(!d.sample.trim()||!d.method))error='Identifique a amostra e o método de medição.';
     const g=grams(d);if(g!==null)d.grammage=g.toFixed(1);
    }
    if(activity==='remodelagem'&&Number(d.result_qty)<1)error='Informe a quantidade resultante.';
    if(activity==='condicao'&&d.decision!=='Aguardando decisão'&&(!d.authorizer.trim()||!d.decision_date))error='Informe o responsável e a data da decisão.';
    if(activity==='condicao'&&Number(d.discard_sent_qty)>qty)error='O envio para descarte não pode exceder a quantidade avaliada neste lançamento.';
    if(error){feedback.textContent=error;return;}
    submit.disabled=true;
    closeEntry.disabled=true;
    feedback.textContent='Salvando…';
    try{
     const details={...editing?.details,...d};
     if(activity==='peca_nova'&&!Object.hasOwn(d,'grammage'))delete details.grammage;
     if(activity==='reparo'&&editing){delete details.repair;delete details.defect;}
     const body={service_date,activity,piece_type:piece_type.trim(),quantity:qty,lot:lot.trim()||null,customer:customer.trim()||null,details:Object.fromEntries(Object.entries(details).filter(([,v])=>v!==''))};
     if(editing){
      const saved=await correct(editing,'edit',body);
      dialog.close();
      edited(saved);
      return;
     }
     const payload=JSON.stringify(body);
     if(previousPayload&&previousPayload!==payload)id=crypto.randomUUID();
     previousPayload=payload;
     await persist(id,body);
     id=crypto.randomUUID();previousPayload=undefined;form.reset();activityField.value="";form.elements.service_date.value=dateNow();detail.replaceChildren();updatePreview();feedback.textContent='';dialog.close();entryFeedback.textContent='Lançamento salvo.';
    }catch(error){feedback.textContent=editing?correctionError(error,'Não foi possível confirmar a correção.'): 'Não foi possível confirmar o lançamento. Tente salvar novamente.';}
    finally{submit.disabled=false;closeEntry.disabled=false;}
   };
  };
  root.querySelector('[data-entry]')?.addEventListener('click',()=>entry());
  root.querySelector('[data-panel]')?.addEventListener('click',panel);
  root.querySelector('[data-daily-report]')?.addEventListener('click',dailyReport);
  root.querySelector('[data-mine]')?.addEventListener('click',async ()=>{
   const version=++screen;
   content.textContent='Carregando seus lançamentos…';
   try {
    const rows=await loadPanelRows(null,null,{mine:true,repairs:false});
    if(version===screen)renderPanel(content,rows,false,corrections);
   }catch{if(version===screen)content.textContent='Não foi possível carregar seus lançamentos.';}
  });
  root.querySelector('[data-team-entries]')?.addEventListener('click',async()=>{
   const version=++screen;
   content.textContent='Carregando lançamentos da equipe…';
   try{
    const rows=await loadPanelRows(null,null,{repairs:false,includeHistory:false});
    if(version===screen)renderPanel(content,rows,false,{...corrections,title:'Lançamentos da equipe'});
   }catch{if(version===screen)content.textContent='Não foi possível carregar os lançamentos da equipe.';}
  });
  const quickEntry=()=>{
   ++screen;
   content.innerHTML='<h2>Lançar reparo</h2><p><strong>'+escape(identity)+'</strong> · <time data-sew-today>'+escape(dateNow().split('-').reverse().join('/'))+'</time></p>'+
    '<form class="sew-grid" data-quick-repair>'+
    '<label>Peça<input name="piece_type" list="sew-quick-pieces" maxlength="160" required></label>'+
    '<datalist id="sew-quick-pieces">'+options(['Campo','Privativo','Capote','Lençol','Fronha','Toalha'])+'</datalist>'+
    select('service','Serviço principal',repairServices)+
    '<label>Quantidade<input name="quantity" type="number" min="1" max="2147483647" step="1" inputmode="numeric" required></label>'+
    '<label data-sew-other hidden>Qual serviço?<input name="other" maxlength="160"></label>'+
    '<details style="grid-column:1/-1"><summary>Data, defeito, lote, cliente ou retrabalho</summary><div class="sew-grid">'+
    input('service_date','Data do serviço','date',true)+select('defect','Defeito observado',reason,false)+
    input('lot','Lote ou referência')+input('customer','Cliente ou origem')+input('notes','Observações')+
    '<label><input type="checkbox" name="rework"> É retorno de reparo</label>'+
    '<div data-sew-return hidden>'+input('previous','Referência do reparo anterior')+input('return_reason','Motivo do retorno')+'</div></div></details>'+
    '<div><button type="submit" class="q142-btn q142-primary">Registrar reparo</button><p role="status"></p></div></form>';
   const form=content.querySelector('form'), submit=form.querySelector('[type=submit]'), feedback=form.querySelector('[role=status]');
   const f=form.elements;
   f.service_date.value=f.service_date.max=dateNow();
   const sync=()=>{
    form.querySelector('[data-sew-other]').hidden=f.service.value!=='Outro';
    f.other.required=f.service.value==='Outro';
    form.querySelector('[data-sew-return]').hidden=!f.rework.checked;
    f.previous.required=f.return_reason.required=f.rework.checked;
   };
   form.oninput=sync;
   sync();
   let lastPayload, key;
   form.onsubmit=async event=>{
    event.preventDefault();
    if(submit.disabled)return;
    const qty=Number(f.quantity.value);
    if(!Number.isInteger(qty)||qty<1||!f.piece_type.value.trim()||
       (f.other.required&&!f.other.value.trim())||
       (f.rework.checked&&(!f.previous.value.trim()||!f.return_reason.value.trim()))){
     feedback.textContent='Confira a peça, o serviço, a quantidade e a referência quando houver retorno.';
     return;
    }
    const record={
     service_date:f.service_date.value,activity:'reparo',piece_type:f.piece_type.value.trim(),quantity:qty,
     lot:f.lot.value.trim()||null,customer:f.customer.value.trim()||null,
     details:{repairs:[{service:f.service.value,defect:f.defect.value||null,quantity:qty}],
      status:'Aguardando conferência',repair_scoring:'pending',notes:f.notes.value.trim(),
      ...(f.other.required?{other_service:f.other.value.trim()}:{}),
      ...(f.rework.checked?{previous:f.previous.value.trim(),return_reason:f.return_reason.value.trim()}:{})}
    };
    const payload=JSON.stringify(record);
    if(lastPayload!==payload){lastPayload=payload;key=crypto.randomUUID();}
    submit.disabled=true;
    try{
     await persist(key,record);
     form.reset();f.service_date.value=dateNow();sync();lastPayload=null;
     feedback.textContent='Reparo registrado · '+number(qty)+' pç informadas. Pontuação a conferir.';
    }catch{feedback.textContent='Não foi possível confirmar. O preenchimento foi mantido para reenvio.';}
    finally{submit.disabled=false;}
   };
  };
  root.querySelector('[data-repair-entry]')?.addEventListener('click',quickEntry);
  if(access.write&&(launch||!access.manage))quickEntry();else await panel();
 }catch{message.textContent='Não foi possível abrir a Costura. Atualize a página para tentar novamente.';}
}
