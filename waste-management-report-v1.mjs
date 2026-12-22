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
const post = 'https://homolog-fase1-base.portal-sgq-gao.pages.dev/quimicos#residuos';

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
const daysInMonth=month=>{
  const lastDay=new Date(nextMonth(month,1)+'-01T00:00:00Z');
  lastDay.setUTCDate(0);
  return lastDay.getUTCDate();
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
  const priorMonth=nextMonth(current,-1);
  const basis=[...paid[0].keys()].filter(month=>month<current&&paid[1].has(month)).sort().slice(-3);
  const paidInBasis=sumKnown(basis.map(month=>paid[0].get(month)+paid[1].get(month)));
  const monthlyReference=basis.length?Math.round(paidInBasis/basis.length):null;
  const priorMtrs=documented.filter(item=>item.date.startsWith(priorMonth));
  const hasBoth=items=>carriers.every(company=>items.some(item=>item.carrier.toLowerCase()===company));
  const priorEstimate=hasBoth(priorMtrs)&&priorMtrs.every(item=>Number.isFinite(item.cents))
    ?sumKnown(priorMtrs.map(item=>item.cents)):null;
  const monthToDate=documented.filter(item=>item.date.startsWith(current));
  const currentEstimate=sumKnown(monthToDate.map(item=>item.cents));
  const currentUnpriced=monthToDate.filter(item=>!Number.isFinite(item.cents)).length;
  const currentCutoff=monthToDate.map(item=>item.date).sort().at(-1);
  const elapsed=currentCutoff?Number(currentCutoff.slice(-2)):0;
  const remaining=elapsed?daysInMonth(current)-elapsed:null;
  const usable=hasBoth(monthToDate)&&!currentUnpriced&&elapsed>0;
  const byPrior=usable&&priorEstimate!=null
    ?currentEstimate+Math.round(priorEstimate*remaining/daysInMonth(priorMonth)):null;
  const byCurrent=usable?currentEstimate+Math.round(currentEstimate*remaining/elapsed):null;
  const projection=[1,2,3].map(step=>({month:nextMonth(current,step),projected:monthlyReference}));
  const auditedDates=[...new Map([...priorMtrs,...monthToDate].map(item=>[
    item.carrier+':'+item.date,item
  ])).values()].filter(item=>carriers.includes(item.carrier.toLowerCase()));
  const offSchedule=auditedDates.filter(item=>!schedule[carriers.indexOf(item.carrier.toLowerCase())]
    .includes(dayOfWeek(item.date))).length;
  const months=new Set([...paid.flatMap(map=>[...map.keys()]),...selected.map(item=>item.date.slice(0,7)),
    ...(budgets?.keys()??[])].filter(inMonths));
  const finance=[...months].sort().map(month=>{
    const [indcom,bioreverse]=paid.map(map=>map.get(month)??null);
    const items=selected.filter(item=>item.date.startsWith(month));
    return {month,indcom,bioreverse,paid:sumKnown([indcom,bioreverse]),budget:budgets?.get(month),
      estimate:sumKnown(items.map(item=>item.cents)),weight:sumKnown(items.map(item=>item.weight)),
      unpriced:items.filter(item=>!Number.isFinite(item.cents)).length};
  });
  const referenceMonths=basis.map(month=>{
    const [indcom,bioreverse]=paid.map(map=>map.get(month));
    return {month,indcom,bioreverse,paid:indcom+bioreverse,auditBasis:true};
  });
  return {finance,projection,basis,referenceMonths,paidInBasis,monthlyReference,
    quarterReference:monthlyReference==null?null:monthlyReference*projection.length,
    current,currentEstimate,currentUnpriced,currentCutoff,priorMonth,priorEstimate,remaining,
    byPrior,byCurrent,offSchedule,auditedDates:auditedDates.length,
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
  const {finance,projection,basis,referenceMonths,paidInBasis,monthlyReference,quarterReference,current,currentEstimate,
    currentUnpriced,currentCutoff,priorMonth,priorEstimate,remaining,byPrior,byCurrent,
    offSchedule,auditedDates,paidInScope,estimateInScope,unpricedInScope}=spending;
  const closing=[byPrior,byCurrent].filter(Number.isFinite).sort((a,b)=>a-b);
  const range=closing.length&&closing[0]!==closing.at(-1)?brl(closing[0])+' a '+brl(closing.at(-1)):brl(closing[0]);
  const series=[['Pago confirmado','paid'],['MTRs no recorte','estimate'],['Estimativa para o mês','projected']];
  const chartByMonth=new Map([...referenceMonths,...finance].map(row=>[row.month,row]));
  for(const row of projection)chartByMonth.set(row.month,{...chartByMonth.get(row.month),...row});
  if(closing.length) chartByMonth.set(current,{...chartByMonth.get(current),month:current,projected:closing.at(-1)});
  const chartRows=[...chartByMonth.values()].sort((a,b)=>a.month.localeCompare(b.month));
  const maxValue=Math.max(1,...chartRows.flatMap(row=>series.map(([,key])=>row[key]??0)));
  const chart=`<div class="chart" aria-label="Gráfico de gastos por mês">
    ${chartRows.map(row=>`<details class="chart-month"><summary>${escape(label(row.month))}${row.auditBasis?' · histórico fora do recorte':''}
      ${series.filter(([,key])=>row[key]!=null).map(([name,key])=>`<span class="chart-row"><span>${escape(name)}</span>
        <span class="track" aria-hidden="true"><span class="${key}" style="width:${Math.max(0,row[key])/maxValue*100}%"></span></span>
        <b>${brl(row[key])}</b></span>`).join('')}</summary>
      <p>Baixas por competência · Indicom ${brl(row.indcom)} · Bioreverse ${brl(row.bioreverse)}.</p>
      ${row.estimate!=null?`<p>MTRs no recorte · ${kg(row.weight)} kg${row.unpriced?' · '+row.unpriced+' sem valor apurado':''}.</p>`:''}
      ${row.month===current&&closing.length?`<p>Fechamento estimado do mês inteiro · ${range}. A barra mostra o maior cenário disponível.</p>`:''}
      ${row.month>current&&row.projected!=null?`<p>Provisão pela média das competências com baixa das duas coletoras.</p>`:''}
    </details>`).join('')}</div>`;
  const largest=comparison.filter(row=>Number.isFinite(row.rate)&&Math.abs(row.rate)>.05)
    .reduce((largest,row)=>!largest||Math.abs(row.delta)>Math.abs(largest.delta)?row:largest,null);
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
<section><h2>Resumo para decisão</h2><div class="cards">
${card('Pago nas competências do recorte',brl(paidInScope))}${card('Coletas do recorte · estimativa pelos MTRs',brl(estimateInScope))}
${card('Fechamento estimado do mês atual',range)}${card('Provisão dos próximos três meses',brl(quarterReference))}
</div>
<p>As baixas indicam quanto foi pago. Os MTRs estimam o custo das coletas já realizadas. Os dois valores podem se referir à mesma despesa.</p>
<p>${largest?`<strong>Prioridade para Produção e Qualidade.</strong> Conferir ${escape(largest.week)}, com diferença de ${kg(largest.delta)} kg entre coletoras e GAO nos intervalos comparáveis. <a href="#auditoria-pesos" onclick="document.getElementById('auditoria-pesos').open=true">Ver auditoria semanal</a>.`:'Consulte a auditoria semanal para verificar os pesos e os intervalos pendentes.'}</p>
<p><strong>Para o Financeiro.</strong> ${monthlyReference!=null?`Usar ${brl(monthlyReference)} por mês como referência de provisão e substituir estimativas pelas baixas à medida que forem confirmadas.`:'A provisão aguarda competências com baixa registrada das duas coletoras.'}</p>
</section>
<section><h2>Gasto confirmado, MTRs e previsão no mesmo gráfico</h2>
<p>Abra um mês para conferir as baixas por empresa, os pesos e a cobertura dos valores. ${unpricedInScope?'Há '+unpricedInScope+' MTR(s) do recorte sem valor apurado.':''}</p>${chart}
<p>As baixas incluem a competência completa, mesmo com recorte de alguns dias. A competência corresponde ao mês anterior ao vencimento. Baixas conferidas em ${escape(day(sourceCutoffs.payments))}. O traço indica valor indisponível.</p>
<details><summary>Baixas por coletora e orçamento</summary>${table(['Competência','Pago Indicom','Pago Bioreverse','Total de baixas','Orçamento'],
 finance.map(row=>[label(row.month),brl(row.indcom),brl(row.bioreverse),brl(row.paid),brl(row.budget)]))}</details>
</section>
<section><h2>Como foi calculada a previsão</h2>
<p>${currentEstimate!=null?`Neste mês, os MTRs disponíveis até ${day(currentCutoff)} somam ${brl(currentEstimate)}${currentUnpriced?', com '+currentUnpriced+' MTR(s) ainda sem valor apurado':''}.`:'O fechamento deste mês aguarda MTR com custo apurado.'} ${closing.length?`Os cenários estimam mais ${remaining} dias corridos, contados a partir do último MTR disponível. A faixa muda com a chegada de novos documentos.`:' A estimativa de fechamento precisa de MTRs com valor das duas coletoras.'}</p>
${table(['Fechamento do mês atual','Base do cálculo','Resultado'],[
 ['Ritmo do mês anterior',priorEstimate==null?'MTRs do mês anterior sem base completa':label(priorMonth)+' · '+brl(priorEstimate),brl(byPrior)],
 ['Ritmo do mês atual',currentEstimate==null?'MTRs do mês atual sem base':brl(currentEstimate)+' até '+day(currentCutoff),brl(byCurrent)]
])}
<p>${basis.length?`Para os próximos três meses, a referência é a média das competências ${escape(basis.map(label).join(', '))}, com baixa das duas coletoras. O total pago nessa base foi ${brl(paidInBasis)}.`:'Ainda não há competência com baixa registrada das duas coletoras.'}</p>
${table(['Período','Provisão histórica'],[...projection.map(row=>[label(row.month),brl(row.projected)]),['Total dos três meses',brl(quarterReference)]])}
<p>A previsão usa o ritmo registrado e a série de baixas. A escala regular precisa ser conciliada com as datas efetivas de coleta antes de servir de base para estimar gastos.${auditedDates?` Entre o mês anterior e o atual, ${offSchedule} de ${auditedDates} datas por coletora divergiram da escala cadastrada.`:''}</p></section>
<section><h2>Custo por kg de roupa triada</h2><div class="cards">
${card('MTRs usados como base do indicador',brl(totals.mtr))}${card('Roupa triada na GAO',kg(totals.triaged)+' kg')}
${card('Custo estimado por kg triado',formatWasteCostCents(totals.perKg))}${card('Meta da GAO',formatWasteCostCents(totals.target))}
</div><p>O indicador usa somente roupa triada e MTRs lançados com cobertura compatível. ${escape(totals.note)}</p></section>
<details id="auditoria-pesos"><summary>Comparativo semanal e auditoria de pesos</summary>
${table(['Semana ISO','Indicom (R$)','Bioreverse (R$)','MTR total (R$)','Custo por kg triado'],weekly.map(row=>[row.week,...row.byCompany.map(brl),brl(row.total),formatWasteCostCents(row.perKg)]))}
<p>Desvio = peso das coletoras menos lixo GAO, no mesmo intervalo. A tolerância é de ±5% sobre o lixo GAO. Intervalos iniciados antes da data inicial ficam pendentes para comparação.</p>
${table(['Semana ISO','Coletoras (kg)','GAO (kg)','Desvio (kg)','Desvio (%)','Pendências'],
  comparison.map(row=>[row.week,kg(row.collected),kg(row.gaoWaste),kg(row.delta),number(row.rate,pct),row.pending]))}</details>
<details><summary>MTRs e documentos de auditoria (${manifests.length})</summary>
<p>${includePdfs?`Foram incluídos ${[...pdfs.values()].filter(Boolean).length} PDFs individuais (limite de 60 arquivos e 25 MB). Os pacotes históricos continuam disponíveis na origem.`:'Relação de protocolos e situação dos documentos.'} <a href="${post}">Abrir documentos no Portal</a>.</p>
${manifests.length?`<div class="table-wrap"><table><thead><tr><th>Data</th><th>Coletora</th><th>MTR / protocolo</th><th>kg</th><th>Estimativa (R$)</th><th>Situação</th><th>Evidência</th></tr></thead><tbody>${manifestTable}</tbody></table></div>`:'<p>Sem MTRs no recorte.</p>'}</details>
<p><small>Fontes: Portal SGQ, MTRs SEMAD, CRM GAO e histórico de baixas. CRM até ${escape(day(sourceCutoffs.crm))}. O arquivo pode conter evidências de uso interno.</small></p></main></html>`;
}
