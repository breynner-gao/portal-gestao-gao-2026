import { formatWasteCostCents } from './waste-audit-chart-v1.mjs?v=18';

const money = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const qty = new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2});
const pct = new Intl.NumberFormat('pt-BR',{style:'percent',maximumFractionDigits:2});
const escape = value => String(value??'').replace(/[&<>"']/g,ch=>({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
})[ch]);
const number = (value,format,scale=1) => Number.isFinite(value) ? format.format(value/scale) : '—';
const brl = value => number(value,money,100);
const kg = value => number(value,qty,100);
const day = value => typeof value==='string' ? value.split('-').reverse().join('/') : '—';
const nextMonth = (month,step) => {
  const [year,number]=month.split('-').map(Number);
  return new Date(Date.UTC(year,number-1+step,1)).toISOString().slice(0,7);
};
const label = month => month ? month.slice(5)+'/'+month.slice(0,4) : '—';
const carriers=['indcom','bioreverse'];
const post = 'https://portal-sgq-gao.pages.dev/quimicos#residuos';

const isIsoDay = value => {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const parsed=new Date(value+'T00:00:00Z');
  return Number.isFinite(parsed.getTime())&&parsed.toISOString().slice(0,10)===value;
};

export function wasteReportDateRange(start,end,today) {
  if(!isIsoDay(start)||!isIsoDay(end))throw Error('Informe a data inicial e a data final.');
  if(start>end)throw Error('A data inicial deve ser igual ou anterior à data final.');
  if(end>today)throw Error('A data final deve ser igual ou anterior à data de hoje.');
  return {
    includes:day=>isIsoDay(day)&&day>=start&&day<=end,
    coversInterval:interval=>Boolean(interval.start&&interval.start>=start&&interval.date<=end),
  };
}

const sumKnown=values=>{
  const recorded=values.filter(Number.isFinite);
  return recorded.length?recorded.reduce((sum,value)=>sum+value,0):null;
};
const isDocumented=item=>Number.isFinite(item.weight)&&item.weight>0&&
  !['Pendente de documento por coleta','PDF indisponível','Possível duplicidade operacional'].includes(item.status);
const schedule=[[1,3,5],[2,4,6]];
const dayOfWeek=date=>new Date(date+'T00:00:00Z').getUTCDay();
const monthDays=month=>{
  const lastDay=new Date(nextMonth(month,1)+'-01T00:00:00Z');
  lastDay.setUTCDate(0);
  return Array.from({length:lastDay.getUTCDate()},(_,index)=>month+'-'+String(index+1).padStart(2,'0'));
};

export function wasteReportSpending({payments,events,budgets,start,end,runDate}) {
  const current=runDate.slice(0,7);
  const first=start.slice(0,7),last=end.slice(0,7);
  const inMonths=month=>month>=first&&month<=last;
  const paid=carriers.map(company=>{
    const months=new Map();
    for(const [due,cents] of payments?.[company]??[]){
      if(!isIsoDay(due)||!Number.isInteger(cents)||cents<0)continue;
      const month=nextMonth(due.slice(0,7),-1);
      months.set(month,(months.get(month)??0)+cents);
    }
    return months;
  });
  const documented=events.filter(item=>isIsoDay(item.date)&&item.date<=runDate&&isDocumented(item));
  const selected=documented.filter(item=>item.date>=start&&item.date<=end);
  const basisStart=nextMonth(current,-3)+'-01';
  const profiles=carriers.map(company=>{
    const days=new Map();
    for(const item of documented){
      if(item.carrier.toLowerCase()!==company||item.date<basisStart||item.date.slice(0,7)>=current)continue;
      const list=days.get(item.date)??[];
      list.push(item);
      days.set(item.date,list);
    }
    const pricedDays=[...days.values()].filter(items=>items.every(item=>Number.isFinite(item.cents)));
    const priced=pricedDays.flat();
    const count=pricedDays.length;
    return {count,kgPerDay:count?sumKnown(priced.map(item=>item.weight))/count:null,
      centsPerDay:count?sumKnown(priced.map(item=>item.cents))/count:null};
  });
  const projection=[0,1,2,3].map(step=>{
    const month=nextMonth(current,step);
    const futureDays=monthDays(month).filter(date=>date>runDate);
    const byCompany=profiles.map((profile,index)=>{
      const count=futureDays.filter(date=>schedule[index].includes(dayOfWeek(date))).length;
      return {count,cents:count===0?0:profile.count?Math.round(count*profile.centsPerDay):null,
        weight:count===0?0:profile.count?Math.round(count*profile.kgPerDay):null};
    });
    return {month,byCompany,count:byCompany.reduce((sum,row)=>sum+row.count,0),
      projected:byCompany.every(row=>row.cents!=null)?sumKnown(byCompany.map(row=>row.cents)):null,
      projectedWeight:byCompany.every(row=>row.weight!=null)?sumKnown(byCompany.map(row=>row.weight)):null};
  });
  const months=new Set([...paid.flatMap(map=>[...map.keys()]),...selected.map(item=>item.date.slice(0,7)),
    ...(budgets?.keys()??[])].filter(inMonths));
  const finance=[...months].sort().map(month=>{
    const [indcom,bioreverse]=paid.map(map=>map.get(month)??null);
    const items=selected.filter(item=>item.date.startsWith(month));
    return {month,indcom,bioreverse,paid:sumKnown([indcom,bioreverse]),budget:budgets?.get(month),
      estimate:sumKnown(items.map(item=>item.cents)),weight:sumKnown(items.map(item=>item.weight)),
      unpriced:items.filter(item=>!Number.isFinite(item.cents)).length};
  });
  const monthToDate=documented.filter(item=>item.date.startsWith(current));
  const currentEstimate=sumKnown(monthToDate.map(item=>item.cents));
  const currentUnpriced=monthToDate.filter(item=>!Number.isFinite(item.cents)).length;
  const currentCutoff=monthToDate.map(item=>item.date).sort().at(-1);
  return {finance,projection,profiles,basisStart,currentEstimate,currentUnpriced,currentCutoff,
    currentClosing:currentEstimate!=null&&projection[0].projected!=null?currentEstimate+projection[0].projected:null,
    paidInScope:sumKnown(finance.map(row=>row.paid)),estimateInScope:sumKnown(selected.map(item=>item.cents)),
    unpricedInScope:selected.filter(item=>!Number.isFinite(item.cents)).length};
}

const table = (head,rows) => `<div class="table-wrap"><table><thead><tr>${head.map(item=>`<th scope="col">${escape(item)}</th>`).join('')}</tr></thead>
  <tbody>${rows.map(row=>`<tr>${row.map(item=>`<td>${escape(item)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const card=(title,value)=>`<div class="card"><span>${escape(title)}</span><strong>${escape(value)}</strong></div>`;

export async function embedWasteReportPdfs(manifests,readPdf,{maxBytes=25*1024*1024,maxFiles=60}={}) {
  const encoded=new Map();
  const maxSingle=10*1024*1024;
  let bytesUsed=0, loaded=0;
  for(const {attachment} of manifests){
    if(!attachment || encoded.has(attachment.path) || !/\.pdf$/i.test(attachment.name||attachment.path))continue;
    encoded.set(attachment.path,null);
    if(loaded>=maxFiles||bytesUsed>=maxBytes) continue;
    try{
      const file=await readPdf(attachment.path);
      if(!file.size||file.size>maxSingle||file.size>maxBytes-bytesUsed)continue;
      const bytes=new Uint8Array(await file.arrayBuffer());
      if(String.fromCharCode(...bytes.subarray(0,5))!=='%PDF-')continue;
      const chunks=[];
      for(let offset=0;offset<bytes.length;offset+=8192)chunks.push(String.fromCharCode(...bytes.subarray(offset,offset+8192)));
      encoded.set(attachment.path,{name:attachment.name||'MTR.pdf',data:btoa(chunks.join(''))});
      bytesUsed+=bytes.length;
      loaded++;
    }catch{
      // Keep the metadata visible when a private attachment cannot be included.
    }
  }
  return encoded;
}

export function renderWasteManagementReport({
  period,runDate,dates,totals,spending,comparison,weekly,manifests,pdfs=new Map(),includePdfs=false,sourceCutoffs={}
}) {
  const styles=`
*{box-sizing:border-box}body{font:15px/1.5 system-ui,sans-serif;color:#153347;background:#eff4f6;margin:0}
main{width:min(100% - 24px,1080px);margin:22px auto}header{background:#153347;color:white;padding:24px;border-radius:10px}
h1{font-size:clamp(24px,4vw,38px);margin:5px 0}h2{font-size:20px;margin:.2em 0 .7em}p{margin:.5em 0}
section,details{background:white;margin:14px 0;border-radius:9px;padding:18px;border:1px solid #dae5ea}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:8px}.card{background:#e8f4f1;border-radius:6px;padding:12px}
.card strong{display:block;font-size:20px}.card span,small{color:#406271}.table-wrap{overflow:auto}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}td,th{text-align:left;padding:7px 9px;border-bottom:1px solid #d9e6eb;vertical-align:top}
th{background:#eaf1f5}.chart{display:grid;gap:5px;margin:12px 0}
.chart-row{display:grid;grid-template-columns:minmax(110px,155px) 1fr minmax(85px,auto);gap:8px;align-items:center;font-size:12px}
.track{background:#eef4f6;border-radius:4px;height:10px}.track span{display:block;height:100%;background:#346797;border-radius:4px}
.track .estimate{background:#835912}.track .projected{background:#008579}.chart-month{margin:0;padding:9px}.chart-month .chart-row{font-weight:400;margin-top:5px}.chart-row b{text-align:right}.chart-month[open] summary{margin-bottom:4px}summary{cursor:pointer;font-weight:700}a{color:#086454}details[open] summary{margin-bottom:10px}
@media print{body{background:white}main{width:100%;margin:0}header{background:white;color:#153347;padding:8px 0}section,details{padding:10px}tr{break-inside:avoid}}
`;
  const {finance,projection,profiles,basisStart,currentEstimate,currentUnpriced,currentCutoff,currentClosing,
    paidInScope,estimateInScope,unpricedInScope}=spending;
  const series=[['Pago','paid'],['Coletas realizadas (MTR)','estimate'],['Coletas futuras','projected']];
  const chartByMonth=new Map(finance.map(row=>[row.month,row]));
  for(const row of projection)chartByMonth.set(row.month,{...chartByMonth.get(row.month),...row});
  const chartRows=[...chartByMonth.values()].sort((a,b)=>a.month.localeCompare(b.month));
  const maxValue=Math.max(1,...chartRows.flatMap(row=>series.map(([,key])=>row[key]??0)));
  const chart=`<div class="chart" aria-label="Gráfico de gastos por mês">
    ${chartRows.map(row=>`<details class="chart-month"><summary>${escape(label(row.month))}
      ${series.map(([name,key])=>`<span class="chart-row"><span>${escape(name)}</span>
        <span class="track" aria-hidden="true"><span class="${key}" style="width:${Math.max(0,row[key]??0)/maxValue*100}%"></span></span>
        <b>${brl(row[key])}</b></span>`).join('')}</summary>
      <p>Baixas por competência · Indicom ${brl(row.indcom)} · Bioreverse ${brl(row.bioreverse)}.</p>
      ${row.estimate!=null?`<p>MTRs no recorte · ${kg(row.weight)} kg${row.unpriced?' · '+row.unpriced+' sem valor apurado':''}.</p>`:''}
      ${row.byCompany?`<p>Projeção · ${row.count} coletas · ${row.projectedWeight==null?'peso sem base':kg(row.projectedWeight)+' kg'}.</p>
        <p>Indicom ${brl(row.byCompany[0].cents)} (${row.byCompany[0].count} coletas) · Bioreverse ${brl(row.byCompany[1].cents)} (${row.byCompany[1].count} coletas).</p>`:''}
    </details>`).join('')}</div>`;
  const manifestTable=manifests.map(row=>{
    const pdf=pdfs.get(row.attachment?.path);
    const status=pdf ? 'PDF incluído' : row.attachment ? 'Anexo disponível no Portal' :
      row.packageName ? 'Consultar '+row.packageName+' no Portal' : 'PDF sem vínculo';
    const download=pdf&&/^[A-Za-z0-9+/]+={0,2}$/.test(pdf.data)
      ? `<br><a download="${escape(pdf.name)}" href="data:application/pdf;base64,${pdf.data}">Baixar PDF do MTR</a>` : '';
    return `<tr>${[day(row.date),row.carrier,row.protocol||'—',kg(row.weight),brl(row.cents),row.status||'Lançado'].map(item=>`<td>${escape(item)}</td>`).join('')}
      <td>${escape(status)}${download}</td></tr>`;
  }).join('');
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>GAO · Relatório de resíduos</title><style>${styles}</style><main>
<header><small style="color:#c1e4df">GAO LAVANDERIA · GERÊNCIA DE QUALIDADE</small><h1>Relatório gerencial de resíduos</h1>
<p>${escape(period)} · ${escape(dates)} · Emitido em ${escape(day(runDate))}</p></header>
<section><h2>Gasto e previsão de coletas</h2><div class="cards">
${card('Pago nas competências do recorte',brl(paidInScope))}${card('Coletas do recorte · estimativa pelos MTRs',brl(estimateInScope))}
${card('Coletas restantes neste mês · previsão',brl(projection[0].projected))}${card('Fechamento estimado deste mês',brl(currentClosing))}
</div>
<p>O valor pago vem das baixas. O valor dos MTRs é uma estimativa das coletas já realizadas. Eles podem se referir às mesmas coletas e não devem ser somados.${unpricedInScope?' Há '+unpricedInScope+' MTR(s) do recorte sem valor apurado.':''}</p>
<p>${currentEstimate!=null?`Neste mês, há ${brl(currentEstimate)} estimados pelos MTRs disponíveis até ${day(currentCutoff)}${currentUnpriced?', com '+currentUnpriced+' MTR(s) sem valor apurado':''}. O fechamento soma esse valor à previsão de ${projection[0].count} coletas após a emissão. Dias sem registro até a emissão podem deixar o fechamento parcial.`:'O fechamento deste mês aguarda MTR com custo apurado.'}</p>
<p>Abra um mês no gráfico para conferir os valores por coletora, os pesos e o número de coletas projetadas.</p>${chart}
<p>As baixas são mostradas pelo mês anterior ao vencimento e incluem a competência inteira. Baixas conferidas em ${escape(day(sourceCutoffs.payments))}. O traço indica valor indisponível.</p>
<details><summary>Baixas por coletora e orçamento</summary>${table(['Competência','Pago Indicom','Pago Bioreverse','Total de baixas','Orçamento'],
 finance.map(row=>[label(row.month),brl(row.indcom),brl(row.bioreverse),brl(row.paid),brl(row.budget)]))}</details>
<p>A previsão multiplica os dias de coleta previstos pelo custo médio e peso médio por dia de coleta em cada empresa. Base de ${escape(day(basisStart))} até o fim do mês anterior, com ${profiles[0].count} dias com custo apurado da Indicom e ${profiles[1].count} da Bioreverse. A escala regular considera Indicom às segundas, quartas e sextas e Bioreverse às terças, quintas e sábados. Feriados e remanejamentos podem alterar o resultado.</p>
${table(['Coletora','Dias na base','Custo médio por dia de coleta','Peso médio (kg)'],profiles.map((profile,index)=>[
  ['Indicom','Bioreverse'][index],profile.count,brl(profile.centsPerDay),kg(profile.kgPerDay)
]))}
${table(['Período de previsão','Coletas','Resíduos (kg)','Indicom','Bioreverse','Gasto previsto'],projection.map((row,index)=>[
  label(row.month)+(index===0?' · após emissão':''),row.count,kg(row.projectedWeight),...row.byCompany.map(item=>brl(item.cents)),brl(row.projected)
]))}</section>
<section><h2>Custo por kg de roupa triada</h2><div class="cards">
${card('MTRs usados como base do indicador',brl(totals.mtr))}${card('Roupa triada na GAO',kg(totals.triaged)+' kg')}
${card('Custo estimado por kg triado',formatWasteCostCents(totals.perKg))}${card('Meta da GAO',formatWasteCostCents(totals.target))}
</div><p>O indicador usa somente roupa triada e MTRs lançados com cobertura compatível. ${escape(totals.note)}</p></section>
<details><summary>Comparativo semanal e auditoria de pesos</summary>
${table(['Semana ISO','Indicom (R$)','Bioreverse (R$)','MTR total (R$)','Custo por kg triado'],weekly.map(row=>[row.week,...row.byCompany.map(brl),brl(row.total),formatWasteCostCents(row.perKg)]))}
<p>Desvio = peso das coletoras menos lixo GAO, no mesmo intervalo. A tolerância é de ±5% sobre o lixo GAO. Intervalos iniciados antes da data inicial ficam pendentes para comparação.</p>
${table(['Semana ISO','Coletoras (kg)','GAO (kg)','Desvio (kg)','Desvio (%)','Pendências'],
  comparison.map(row=>[row.week,kg(row.collected),kg(row.gaoWaste),kg(row.delta),number(row.rate,pct),row.pending]))}</details>
<details><summary>MTRs e documentos de auditoria (${manifests.length})</summary>
<p>${includePdfs?`Foram incluídos ${[...pdfs.values()].filter(Boolean).length} PDFs individuais (limite de 60 arquivos e 25 MB). Os pacotes históricos continuam disponíveis na origem.`:'Relação de protocolos e situação dos documentos.'} <a href="${post}">Abrir documentos no Portal</a>.</p>
${manifests.length?`<div class="table-wrap"><table><thead><tr><th>Data</th><th>Coletora</th><th>MTR / protocolo</th><th>kg</th><th>Estimativa (R$)</th><th>Situação</th><th>Evidência</th></tr></thead><tbody>${manifestTable}</tbody></table></div>`:'<p>Sem MTRs no recorte.</p>'}</details>
<p><small>Fontes: Portal SGQ, MTRs SEMAD, CRM GAO e histórico de baixas. CRM até ${escape(day(sourceCutoffs.crm))}. O arquivo pode conter evidências de uso interno.</small></p></main></html>`;
}
