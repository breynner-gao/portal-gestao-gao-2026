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

export function wasteReportForecast(payments,runDate) {
  const currentMonth=runDate.slice(0,7);
  const totals=Object.fromEntries(carriers.map(company=>[company,new Map()]));
  for(const company of carriers){
    for(const [due,cents] of payments?.[company]??[]){
      if(!/^\d{4}-\d{2}-\d{2}$/.test(due)||!Number.isInteger(cents)||cents<0)continue;
      const month=nextMonth(due.slice(0,7),-1);
      totals[company].set(month,(totals[company].get(month)??0)+cents);
    }
  }
  const basis=[...totals.indcom.keys()].filter(month=>month<currentMonth&&totals.bioreverse.has(month)).sort().slice(-3);
  const average=carriers.map(company=>basis.length ? Math.round(
    basis.reduce((sum,month)=>sum+totals[company].get(month),0)/basis.length) : null);
  const period=[1,2,3].map(step=>nextMonth(currentMonth,step));
  return {basis,period,average,total:basis.length ? average[0]+average[1] : null};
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
  period,runDate,dates,totals,finance,forecast,comparison,weekly,manifests,pdfs=new Map(),includePdfs=false,sourceCutoffs={}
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
.chart-row{display:grid;grid-template-columns:minmax(100px,155px) 1fr auto;gap:8px;align-items:center;font-size:12px}
.track{background:#eef4f6;border-radius:4px;height:10px}.track span{display:block;height:100%;background:#346797;border-radius:4px}
.track .projected{background:#008579}summary{cursor:pointer;font-weight:700}a{color:#086454}details[open] summary{margin-bottom:10px}
@media print{body{background:white}main{width:100%;margin:0}header{background:white;color:#153347;padding:8px 0}section,details{padding:10px}tr{break-inside:avoid}}
`;
  const chartRows=[
    ...finance.map(row=>({month:row.month,value:row.paid,kind:'Baixas'})),
    ...forecast.period.map(month=>({month,value:forecast.total,kind:'Previsão'}))
  ].filter(row=>Number.isFinite(row.value));
  const maxValue=Math.max(1,...chartRows.map(row=>row.value));
  const chart=chartRows.length ? `<div class="chart" aria-label="Gráfico de gastos">
    ${chartRows.map(row=>`<div class="chart-row"><span>${escape(label(row.month))} · ${row.kind}</span>
      <div class="track"><span class="${row.kind==='Previsão'?'projected':''}" style="width:${Math.max(0,row.value)/maxValue*100}%"></span></div>
      <b>${brl(row.value)}</b></div>`).join('')}</div>` : '';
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
<section><h2>Resumo do período</h2><div class="cards">
${card('Total estimado pelos MTRs',brl(totals.mtr))}${card('Roupa triada na GAO',kg(totals.triaged)+' kg')}
${card('Custo estimado por kg triado',formatWasteCostCents(totals.perKg))}${card('Meta da GAO',formatWasteCostCents(totals.target))}
</div><p>Estimativa calculada pelos MTRs lançados. O indicador usa roupa triada e MTRs com cobertura compatível. ${escape(totals.note)}</p></section>
<section><h2>Financeiro por competência</h2>${chart}<p>Os valores mensais incluem a competência completa, mesmo com filtro por semana ou dia.</p>
${table(['Competência','Pago Indicom','Pago Bioreverse','Total de baixas','Orçamento'],
 finance.map(row=>[label(row.month),brl(row.indcom),brl(row.bioreverse),brl(row.paid),brl(row.budget)]))}
<p>Competência corresponde ao mês anterior ao vencimento. Baixas conferidas em ${escape(day(sourceCutoffs.payments))}. Traço indica ausência de base.</p></section>
<section><h2>Previsão dos próximos 3 meses</h2>
<p>${forecast.basis.length?`Média de ${escape(forecast.basis.map(label).join(', '))}, competências com baixa das duas coletoras. `:'Histórico conjunto insuficiente. '}Previsão sujeita à variação dos volumes e tarifas.</p>
${table(['Mês','Indicom','Bioreverse','Total previsto'],[
  ...forecast.period.map(month=>[label(month),...forecast.average.map(brl),brl(forecast.total)]),
  ['3 meses',...forecast.average.map(v=>brl(v==null?null:v*3)),brl(forecast.total==null?null:forecast.total*3)]
])}</section>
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
