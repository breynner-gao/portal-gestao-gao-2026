import { collectionEvents, collectionWasteCost, collectionIntervals, weeklyCollectionIntervals, collectionDivergences } from './waste-collection-intervals-v1.mjs?v=3';
import { hospitalPeriodMetrics } from './waste-hospital-triage-v1.mjs?v=1';
import { annualChartRows, formatWasteCostBRL, formatWasteCostCents, mountWasteChart } from './waste-audit-chart-v1.mjs?v=22';
import { embedWasteReportPdfs, renderWasteManagementReport, wasteReportDateRange, wasteReportSpending } from './waste-management-report-v1.mjs?v=3';

const references = {
  workbook:'Planilha de auditoria',
  indcom:'Manifestos INDCOM',
  june:'Comprovantes de junho',
  july:'Comprovantes de julho',
  october:'Comprovantes de outubro',
  indcomInvoice:'Nota fiscal INDCOM',
  bioInvoice:'Nota fiscal BIOREVERSE',
  indcomFinance:'Financeiro INDCOM',
  bioFinance:'Financeiro BIOREVERSE',
};

function competenceFor(due){
  const [year,month]=due.split('-').map(Number);
  return new Date(Date.UTC(year,month-2,1)).toISOString().slice(0,7);
}

function sumRecorded(values){
  const recorded=values.filter(value=>value!=null);
  return recorded.length?recorded.reduce((total,value)=>total+value,0):null;
}

const costCompanies=[
  {key:'indcom',label:'Indicom',evidence:'indcomFinance'},
  {key:'bioreverse',label:'Bioreverse',evidence:'bioFinance'},
];
const totalCostSeries=costCompanies.length;
export const WASTE_COST_TARGET=0.015;
export function wasteCostTargetStatus(cost){
  if(cost==null) return 'Sem base para comparar';
  if(cost>WASTE_COST_TARGET) return 'Acima da meta';
  if(cost<WASTE_COST_TARGET) return 'Abaixo da meta';
  return 'Na meta';
}
const costSeriesLabel=index=>costCompanies[index]?.label??'Indicom + Bioreverse';
const perSeries=(metrics,index)=>index===totalCostSeries
  ?{paid:metrics.totalPaid,cost:metrics.totalCost,amount:metrics.totalAmount,estimated:metrics.totalEstimated,
    costWeight:metrics.totalCostWeight,titles:metrics.companies.flatMap(company=>company.titles),
    estimates:metrics.companies.flatMap(company=>company.estimates)}
  :metrics.companies[index];

export function operatingMetrics(rows,payments,weekly,live=[]){
  const triaged=sumRecorded(rows.map(row=>row.crm_triage?.[1]));
  const weights=new Map();
  for (const row of rows) {
    const weight=row.crm_triage?.[1];
    if (weight>0) {
      const month=row.d.slice(0,7);
      weights.set(month,(weights.get(month)??0)+weight);
    }
  }
  const coveredMonths=new Set();
  const companies=costCompanies.map((company,index)=>{
    const waste=sumRecorded(rows.map(row=>row.documentWeights?.[index]));
    const titles=weekly?[]:(payments?.[company.key]??[]).filter(([due])=>weights.has(competenceFor(due)));
    const paid=sumRecorded(titles.map(([,cents])=>cents));
    const amounts=[];
    const estimates=[];
    if (!weekly) for (const [month,weight] of weights) {
      const actual=sumRecorded(titles.filter(([due])=>competenceFor(due)===month).map(([,cents])=>cents));
      const mtrs=live.filter(row=>row.date.startsWith(month)&&row.carrier.toLowerCase()===company.key);
      const estimate=sumRecorded(mtrs.map(row=>row.cents));
      if(actual==null) estimates.push(...mtrs);
      const amount=actual??estimate;
      if (amount!=null) {
        coveredMonths.add(month);
        amounts.push({amount,weight,estimated:actual==null});
      }
    }
    const amount=sumRecorded(amounts.map(row=>row.amount));
    const costWeight=amounts.reduce((sum,row)=>sum+row.weight,0);
    return {
      rate:waste!=null&&triaged>0?waste/triaged:null,
      paid,amount,costWeight,estimates,estimated:amounts.some(row=>row.estimated),
      titles:titles.map(([due,cents])=>({company,due,cents})),
      cost:amount!=null&&costWeight>0?amount/costWeight:null,
      months:new Set(titles.map(([due])=>competenceFor(due))).size,
    };
  });
  const totalAmount=sumRecorded(companies.map(company=>company.amount));
  const totalCostWeight=[...coveredMonths].reduce((sum,month)=>sum+weights.get(month),0);
  return {
    triaged,companies,totalAmount,totalCostWeight,totalEstimated:companies.some(company=>company.estimated),
    totalPaid:sumRecorded(companies.map(company=>company.paid)),
    totalCost:totalAmount!=null&&totalCostWeight>0?totalAmount/totalCostWeight:null
  };
}

export function estimatedCostPerTriagedKg(rows,mtrs){
  const triaged=sumRecorded(rows.map(row=>row.crm_triage?.[1]));
  const total=sumRecorded(mtrs.map(item=>item.cents));
  const unrated=mtrs.filter(item=>item.cents==null).length;
  const daysWithTriage=new Set(rows.filter(row=>row.crm_triage?.[1]>0).map(row=>row.d));
  const missingDays=new Set(mtrs.filter(item=>!daysWithTriage.has(item.date)).map(item=>item.date)).size;
  return {triaged,total,unrated,missingDays,
    perKg:total!=null&&triaged>0&&!unrated&&!missingDays?total/triaged:null};
}

// October's INDCOM NFS-e shows the net amount due. Keep it distinct from a paid title.
const octoberIndcomInvoice = {cents:490965,label:'NFS-e 215918 · valor líquido a pagar',evidence:'indcomInvoice'};

export function monthlyWasteTriageCost(month,rows,mtrs,payments,titles=[],partialDay=null){
  const dayLimit=partialDay?.startsWith(month)?partialDay:null;
  const scopedRows=rows.filter(row=>row.d.startsWith(month)&&(!dayLimit||row.d<dayLimit));
  const scopedMtrs=mtrs.filter(item=>item.date.startsWith(month)&&(!dayLimit||item.date<dayLimit));
  const sources=costCompanies.flatMap(({key,label,evidence})=>{
    const paid=(payments?.[key]??[]).filter(([due])=>competenceFor(due)===month);
    if(paid.length&&!dayLimit) return [{company:label,cents:sumRecorded(paid.map(([,cents])=>cents)),label:'Baixas confirmadas',evidence}];
    if(month==='2026-10'&&key==='indcom') return [{company:label,...octoberIndcomInvoice}];
    const billed=(key==='bioreverse'?titles:[]).filter(([due])=>competenceFor(due)===month);
    if(month==='2026-10'&&key==='bioreverse'&&billed.length)
      return [{company:label,cents:sumRecorded(billed.map(([,cents])=>cents)),label:'Título da competência · baixa não confirmada',evidence}];
    const collection=scopedMtrs.filter(item=>item.carrier.toLowerCase()===key);
    if(!collection.length)return [];
    const cost=estimatedCostPerTriagedKg(scopedRows,collection);
    return [{company:label,cents:cost.perKg==null?null:cost.total,label:cost.perKg==null?'MTRs com base incompleta':'Estimativa pelos MTRs',estimated:true}];
  });
  const triaged=sumRecorded(scopedRows.map(row=>row.crm_triage?.[1]));
  const total=sumRecorded(sources.map(source=>source.cents));
  const missing=costCompanies.filter(({label})=>!sources.some(source=>source.company===label&&source.cents!=null)).map(({label})=>label);
  return {triaged,total,sources,missing,dayLimit,perKg:total!=null&&triaged>0?total/triaged:null};
}

export function weeklyMtrCosts(rows, live, weekFor) {
  const weeks = new Map();
  const add = week => {
    if (!weeks.has(week)) weeks.set(week,{rows:[],mtrs:[]});
    return weeks.get(week);
  };
  for (const row of rows) if (row.w) add(row.w).rows.push(row);
  for (const item of live) {
    const week = weekFor(item.date);
    if (week) add(week).mtrs.push(item);
  }
  return [...weeks.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([week,group])=>{
    const {triaged,total,perKg,unrated}=estimatedCostPerTriagedKg(group.rows,group.mtrs);
    const byCompany=costCompanies.map(({key})=>sumRecorded(
      group.mtrs.filter(item=>item.carrier.toLowerCase()===key).map(item=>item.cents)
    ));
    return {week,byCompany,total,triaged,perKg,unrated};
  });
}

export function forecastExpenses(periods,payments,billingTitles=[]){
  return costCompanies.map(({key})=>{
    const paidByMonth=new Map();
    for(const [due,cents] of payments?.[key]??[]){
      const month=competenceFor(due);
      paidByMonth.set(month,(paidByMonth.get(month)??0)+cents);
    }
    const billedByMonth=new Map();
    for(const [due,cents] of key==='bioreverse'?billingTitles:[]){
      const month=competenceFor(due);
      billedByMonth.set(month,(billedByMonth.get(month)??0)+cents);
    }
    const previous=[...paidByMonth].sort(([a],[b])=>a.localeCompare(b));
    const estimates=periods.map(month=>{
      if(paidByMonth.has(month)||billedByMonth.has(month))return Math.max(paidByMonth.get(month)??0,billedByMonth.get(month)??0);
      const samples=previous.filter(([key])=>key<month).slice(-3);
      return samples.length?Math.round(samples.reduce((sum,[,value])=>sum+value,0)/samples.length):null;
    });
    return estimates.length&&estimates.every(value=>value!=null)?sumRecorded(estimates):null;
  });
}

export function panelRowsWithIndcomDocuments(records, annual) {
  const dates = new Map(records.map(row => [row.d, row]));
  const manifests = new Map();
  for (const [day,week,mtr,os,weight,status,file] of annual?.indicom ?? []) {
    if (weight == null) continue;
    if (!dates.has(day)) dates.set(day,{d:day,w:week,v:Array(8).fill(null)});
    if (!manifests.has(day)) manifests.set(day,[]);
    manifests.get(day).push([mtr,os,weight,file,status]);
  }
  return [...dates.values()].map(row => {
    const pdf = manifests.get(row.d) ?? row.pdf ?? [];
    const documentWeight = sumRecorded(pdf.map(item => item[2])) ?? row.v[6];
    const v = row.v.slice();
    v[6] = documentWeight;
    return {...row,v,pdf};
  }).sort((a,b) => a.d.localeCompare(b.d));
}

export function includeLiveMtrDocuments(annual, live, weekFor) {
  if (!annual) return annual;
  const indicom = annual.indicom.slice();
  const bioreverse = annual.bioreverse.slice();
  for (const {date,carrier,protocol,weight} of live) {
    // Archived periods have audited documents with their own identifiers.
    if (date <= annual.cutoff) continue;
    const week = weekFor(date);
    if (!week) continue;
    const cents = Math.round(weight * 100);
    if (carrier === 'INDCOM' && !indicom.some(row => row[2] === protocol)) {
      indicom.push([date,week,protocol,null,cents,'MTR concluído · Histórico']);
    } else if (carrier === 'BIOREVERSE' && !bioreverse.some(row => row[2] === protocol)) {
      bioreverse.push([date,week,protocol,cents,'MTR concluído · Histórico']);
    }
  }
  return {...annual,indicom,bioreverse};
}

export function mergeSemadMtrs(rows, semand, live) {
  const byDate = new Map(rows.map(row=>[row.d,{...row,v:row.v.slice()}]));
  const ids = new Set((semand ?? []).map(item=>String(item[1]).trim().replace(/^0+/,'')));
  const added=[];
  for (const item of live) {
    const column=item.carrier==='INDCOM'?3:item.carrier==='BIOREVERSE'?4:null;
    const id=item.protocol.replace(/^0+/,'');
    const row=byDate.get(item.date);
    if (item.system!=='SEMAD'||column===null||!row||ids.has(id)) continue;
    if (semand==null && rows.find(original=>original.d===item.date)?.v[column]>0) continue;
    ids.add(id);
    const weight=Math.round(item.weight*100);
    row.v[column]=(row.v[column]??0)+weight;
    added.push([item.date,item.protocol,item.carrier,'Histórico de coletas','Lançado no Histórico',null,weight,null]);
  }
  return {rows:[...byDate.values()],added};
}

export function mountAudit(root,history,downloadDocument,loadSource,budgets=null,saveBudget,liveCollections=null,semandRecords=null){
  const {records:data,indcom_audit:indcomAudit,billing_titles:billingTitles,documents:attachmentNames}=history;
  const live = globalThis.GAO_WASTE_MTR_VALUE.records(liveCollections);
  const archive = attachmentNames.annual2026;
  const liveWeek = day => {
    try {
      const {year,week} = globalThis.GAO_ISO_WEEK.info(day);
      return year+'-S'+String(week).padStart(2,'0');
    } catch { return null; }
  };
  const annual=includeLiveMtrDocuments(archive,live,liveWeek);
  const events=collectionEvents(archive,live,globalThis.GAO_WASTE_MTR_VALUE.estimate);
  const intervals=collectionIntervals(events,data,liveWeek);
  const newBio = new Map();
  for (const [day,week,protocol,weight] of (annual?.bioreverse.slice(archive.bioreverse.length) ?? [])) {
    if (!newBio.has(day)) newBio.set(day,[]);
    newBio.get(day).push([protocol,weight]);
  }
  const crmTriage=attachmentNames.crm_triage_2026;
  const payments=attachmentNames.confirmedPayments2026;
  const budgetByMonth=new Map((budgets??[]).map(({month,ceiling_cents})=>[month.slice(0,7),Number(ceiling_cents)]));
  const documented=annual?annualChartRows(data,annual):[];
  root.innerHTML=`<div class="waste-audit-filters">
    <label>Mês <select id="wa-month"></select></label>
    <label>Semana ISO <select id="wa-week"></select></label>
    <div class="waste-audit-mode">
      <button type="button" id="wa-monthly" aria-pressed="false">Por mês</button>
      <button type="button" id="wa-weekly" aria-pressed="true">Por semana ISO</button>
    </div>
  </div>
  <section class="waste-section" aria-label="Resumo de resíduos">
    <p id="wa-cardPeriod" class="waste-sub" role="status"></p>
    <div id="wa-quickCards" class="wa-quick-grid"></div>
  </section>
  <section class="waste-section" aria-labelledby="wa-report-title">
    <h3 id="wa-report-title">Relatório gerencial de resíduos</h3>
    <p class="waste-sub">Escolha as datas para ver o valor pago, o custo das coletas e a previsão no mesmo relatório.</p>
    <div class="waste-audit-filters">
      <label>Data inicial <input type="date" id="wa-report-start" required></label>
      <label>Data final <input type="date" id="wa-report-end" required></label>
    </div>
    <label><input type="checkbox" id="wa-report-pdfs"> Incluir PDFs de MTR com anexo individual</label>
    <div class="waste-audit-mode">
      <button type="button" id="wa-report-build">Emitir relatório HTML</button>
      <a id="wa-report-download" hidden>Baixar relatório HTML</a>
    </div>
    <p id="wa-report-status" class="waste-sub" role="status"></p>
  </section>
  <section class="waste-section wa-chart" id="wa-chart" aria-label="Gráfico por coletora"></section>
  <section class="waste-section" aria-label="Triagem hospitalar CRM">
    <h3>Triagem hospitalar · mesmo período das coletas</h3>
    <p id="wa-hospitalPeriod" class="waste-sub"></p>
    <div id="wa-hospitalSummary" style="overflow-x:auto"></div>
    <p class="waste-sub">Referência operacional: resíduo e custo de TODAS as coletoras divididos pelo peso triado hospitalar bruto do CRM. A separação de resíduo e custo exclusivamente hospitalares ainda precisa ser confirmada. O peso bruto pode incluir a linha Lixo. Não equivale a indicador hospitalar líquido validado.</p>
    <details><summary>Origem e conferência do peso hospitalar</summary><p id="wa-hospitalOrigin"></p></details>
  </section>
  <section class="waste-section wa-chart" id="wa-costChart" hidden tabindex="-1">
    <div class="wa-chart-head">
      <h3 id="wa-costChartTitle">Custo por kg de roupa triada</h3>
      <div class="waste-audit-mode">
        <button type="button" id="wa-costChartBack" hidden>Voltar a todos os meses</button>
        <button type="button" id="wa-costChartAudit">Auditar período</button>
        <button type="button" id="wa-costChartClose">Voltar ao gráfico de resíduos</button>
      </div>
    </div>
    <p class="waste-sub" id="wa-costChartHint"></p>
    <div id="wa-costBars"></div>
  </section>
  <details class="waste-section" id="wa-operating">
    <summary>Custos por empresa, projeção e orçamento</summary>
    <div id="wa-operatingCards" class="waste-grid"></div>
    <p id="wa-operatingNote" class="waste-sub"></p>
    <button type="button" id="wa-editBudget" hidden>Definir orçamento mensal</button>
  </details>
  <details class="waste-section">
    <summary>Tabelas de conferência por semana e coleta</summary>
    <section id="wa-weeklyCosts" aria-labelledby="wa-weeklyCostsTitle" hidden>
      <h4 id="wa-weeklyCostsTitle">Custo estimado por semana ISO</h4>
      <div id="wa-weeklyCostsTable" class="waste-audit-scroll"></div>
      <p class="waste-sub">Os valores em reais vêm dos MTRs concluídos no recorte. O custo por kg requer peso de roupa triada do CRM nas datas das coletas e tarifa em todos os MTRs da semana.</p>
    </section>
    <section id="wa-divergence" aria-labelledby="wa-divergenceTitle">
      <h4 id="wa-divergenceTitle">Auditoria de peso · coletoras × Produção GAO</h4>
      <p class="waste-sub">Desvio = (Indicom + Bioreverse) − lixo GAO, no mesmo intervalo. A tolerância é de ±5% sobre o lixo GAO. Cada intervalo fecha na data da coleta. O lixo gerado depois da última coleta fica para o próximo fechamento.</p>
      <div id="wa-divergenceCards" class="waste-grid"></div>
      <div id="wa-divergenceWeeks" class="waste-audit-scroll"></div>
      <details><summary>Ver pesos e MTRs de cada coleta</summary><div id="wa-divergenceDetails" class="waste-audit-scroll"></div></details>
    </section>
    <section id="wa-intervalCosts" aria-labelledby="wa-intervalTitle" hidden>
      <h4 id="wa-intervalTitle">Triagem e custo entre coletas por semana ISO</h4>
      <p class="waste-sub">A triagem de cada coleta soma os dias após a coleta anterior até o dia da coleta atual, seguindo a ordem das duas empresas. O intervalo pertence à semana em que a coleta termina. A linha GAO mostra a triagem e o lixo registrados na semana do CRM.</p>
      <div id="wa-intervalTable" class="waste-audit-scroll"></div>
      <details><summary>Conferir intervalos de coleta</summary><div id="wa-intervalDetails" class="waste-audit-scroll"></div></details>
    </section>
  </details>
  <details class="waste-section">
    <summary>Outras fontes e documentos históricos</summary>
  <div id="wa-cards" class="waste-grid"></div>
  ${annual?`<section class="waste-section" aria-labelledby="wa-annualTitle">
    <h3 id="wa-annualTitle">Auditoria de resíduos de 2026</h3>
    <p id="wa-annualCutoff" class="waste-sub"></p>
    <p id="wa-annualTriage" class="waste-sub"></p>
    ${crmTriage?`<section aria-labelledby="wa-scheduleTitle">
      <h4 id="wa-scheduleTitle">Conciliação por dia de coleta</h4>
      <p class="waste-sub">Escala informada: Indicom às segundas, quartas e sextas. Bioreverse às terças, quintas e sábados.</p>
      <p class="waste-sub">A data do documento é a data da coleta. Quando falta peso na Bioreverse em um dia previsto, a tabela mostra a primeira coleta documentada da Indicom no mesmo dia ou depois para conferir a cobertura.</p>
      <label>Mês da conciliação <select id="wa-scheduleMonth"></select></label>
      <div class="waste-audit-scroll" id="wa-scheduleSummary"></div>
      <details><summary id="wa-scheduleGapTitle">Lacunas da Bioreverse</summary>
        <p class="waste-sub">Uma lacuna sinaliza falta de peso positivo no registro da Bioreverse. A coleta da Indicom é uma referência de cobertura. Uma mesma coleta pode aparecer para mais de uma lacuna e seu peso deve ser contado uma única vez.</p>
        <div class="waste-audit-scroll" id="wa-scheduleGaps"></div>
      </details>
      <details><summary>Conferir a escala e os pesos dia a dia</summary><div class="waste-audit-scroll" id="wa-scheduleDays"></div></details>
    </section>`:''}
    ${crmTriage?`<section aria-labelledby="wa-ratesTitle">
      <h4 id="wa-ratesTitle">Fechamento das coletoras · tolerância de ±5%</h4>
      <div class="waste-grid" id="wa-closureCards"></div>
      <p id="wa-closureRange" class="waste-sub"></p>
      <p class="waste-sub">Os percentuais de lixo e coleta usam o peso total triado no CRM. O desvio usa o peso do lixo GAO: (Indicom + Bioreverse − lixo GAO) ÷ lixo GAO × 100.</p>
      <div class="waste-audit-scroll" id="wa-ratesMonths"></div>
      <details><summary>Percentuais por semana ISO</summary><div class="waste-audit-scroll" id="wa-ratesWeeks"></div></details>
      <p class="waste-sub">Dias sem documento e pesos em conferência podem afetar o fechamento. Pesos já registrados na soma das coletoras entram uma única vez.</p>
    </section>`:''}
    <div class="waste-audit-scroll" id="wa-annualMonths"></div>
    <details><summary>Detalhar por semana ISO</summary><div class="waste-audit-scroll" id="wa-annualWeeks"></div></details>
    <details><summary>Conferência dos MTRs da Indicom</summary><div class="waste-audit-scroll" id="wa-annualIndicom"></div></details>
    <details><summary>Conferência da Bioreverse</summary><div class="waste-audit-scroll" id="wa-annualBio"></div></details>
  </section>`:''}
  </details>
  <dialog id="wa-budgetDialog" class="waste-audit-dialog" aria-labelledby="wa-budgetTitle">
    <div class="waste-audit-dialog-head"><h3 id="wa-budgetTitle">Orçamento de resíduos</h3></div>
    <form id="wa-budgetForm">
      <label>Competência <input type="month" name="month" required></label>
      <label>Teto em R$ <input type="number" name="ceiling" min="0" max="999999999.99" step="0.01" required></label>
      <p id="wa-budgetStatus" role="status"></p>
      <button type="submit">Salvar orçamento</button>
      <button type="button" id="wa-budgetClose">Fechar</button>
    </form>
  </dialog>
  <dialog id="wa-detail" class="waste-audit-dialog" aria-labelledby="wa-detailTitle">
    <div class="waste-audit-dialog-head"><div><h3 id="wa-detailTitle"></h3><p id="wa-detailPeriod"></p></div>
    <form method="dialog"><button type="submit" aria-label="Fechar detalhamento">Fechar</button></form></div>
    <p id="wa-detailStatus" role="status"></p>
    <p id="wa-detailDownloadStatus" role="status"></p>
    <label id="wa-detailFilter" hidden>Buscar no detalhamento <input id="wa-detailSearch" type="search"></label>
    <div class="waste-audit-scroll" id="wa-detailRows"></div>
  </dialog>
  <details class="waste-section">
    <summary>Conciliações, manifestos e documentos de referência</summary>
  <section class="waste-section"><h3 id="wa-title"></h3><div class="waste-audit-scroll" id="wa-summary"></div></section>
  <section class="waste-section"><h3>Conciliação INDCOM</h3><div class="waste-audit-scroll" id="wa-indcom"></div></section>
  <details class="waste-section"><summary id="wa-bioTitle">Títulos BIOREVERSE</summary><div class="waste-audit-scroll" id="wa-bioFinance"></div></details>
  <details class="waste-section"><summary id="wa-dailyTitle">Conferência diária</summary><div class="waste-audit-scroll" id="wa-daily"></div></details>
  <details class="waste-section"><summary id="wa-pdfTitle">Manifestos</summary><div class="waste-audit-scroll" id="wa-pdf"></div></details>
  <section class="waste-section"><h3 id="wa-refsTitle">Documentos de referência</h3><ul id="wa-references"></ul>
    <p id="wa-downloadStatus" role="status"></p>
    <p class="waste-sub">Os links disponíveis abrem os pacotes de documentos da coletora. As fontes podem registrar a mesma coleta. Os manifestos usam a data do documento e o SEMAND usa a data do transporte ou da emissão. A coluna de arquivo identifica os PDFs do lote auditado.</p>
  </section>
  </details>`;
  const el=id=>root.querySelector('#wa-'+id);
  const updateChart=mountWasteChart(el('chart'),data,annual,navigatePeriod,openChartAudit,chartTriageCost,WASTE_COST_TARGET);
  function referenceLink(key,label){
    const link=document.createElement('a');
    link.href='#wa-refsTitle';
    link.dataset.attachment=key;
    link.textContent=label;
    return link;
  }
  for(const [key,label] of Object.entries(references)){
    if(!Object.hasOwn(attachmentNames,key)) continue;
    const item=document.createElement('li');
    item.append(referenceLink(key,label));
    el('references').append(item);
  }
  root.onclick=async event=>{
    const link=event.target.closest('a');
    if(!link) return;
    const key=link.dataset.attachment;
    if(key&&Object.hasOwn(attachmentNames,key)){
      event.preventDefault();
      const status=link.closest('dialog')?el('detailDownloadStatus'):el('downloadStatus');
      status.textContent='Preparando documento…';
      try{await downloadDocument(key,attachmentNames[key]);status.textContent='Documento enviado para download.';}
      catch(error){status.textContent=error.message;}
    }else if(link.getAttribute('href')==='#wa-refsTitle'){
      event.preventDefault();
      el('refsTitle').closest('details').open=true;
      el('refsTitle').scrollIntoView({block:'start'});
    }
  };

  const nf=new Intl.NumberFormat('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
  const currency=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
  const costFormat=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',minimumFractionDigits:4,maximumFractionDigits:4});
  const rateFormat=new Intl.NumberFormat('pt-BR',{style:'percent',minimumFractionDigits:2,maximumFractionDigits:2});
  const kg=x=>x===null?'—':nf.format(x/100);
  const date=s=>s.split('-').reverse().join('/');
  const monthName=s=>new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(s+'-01T12:00:00Z'));
  const scopedDates=new Map([...data,...documented].map(row=>[row.d,row]));
  for (const item of live) {
    const week=liveWeek(item.date);
    if (week&&!scopedDates.has(item.date)) scopedDates.set(item.date,{d:item.date,w:week,v:Array(8).fill(null)});
  }
  const baseRows=panelRowsWithIndcomDocuments([...scopedDates.values()],annual);
  const {rows:periodRows,added:liveSemad}=mergeSemadMtrs(baseRows,semandRecords,live);
  const months=[...new Set(periodRows.map(r=>r.d.slice(0,7)))];
  const columns=['Triagem GAO','SEMAND INDCOM','SEMAND BIOREVERSE','SEMAND total','MTR cancelado','PDFs INDCOM','Documentos BIOREVERSE','Documentos total'];
  const visibleMetrics=[0,4,5,6,7,8,10,11];
  const options=(node,items)=>node.replaceChildren(...items.map(([val,label])=>new Option(label,val)));
  options(el('month'),[['all','Todos os meses'],...months.map(m=>[m,monthName(m)+(m<'2026-08'?' · histórico':'')])]);
  let mode='monthly';
  let selectedDay=null;
  function group(rows,key){
    const groups=new Map();
    for(const row of rows){
      const id=key(row);
      if(!groups.has(id))groups.set(id,[]);
      groups.get(id).push(row);
    }
    return [...groups];
  }
  function sum(rows,i){
    const values=rows.map(r=>r.v[i]).filter(x=>x!==null);
    return values.length?values.reduce((a,b)=>a+b,0):null;
  }
  function values(rows){
    const [t,si,sb,c,p]=[0,3,4,5,6].map(i=>sum(rows,i));
    const st=si===null&&sb===null?null:(si||0)+(sb||0);
    const bio=rows.flatMap(r=>newBio.get(r.d)?.map(line=>line[1]) ?? (r.bio?[r.bio[1]]:[]));
    const bp=bio.length?bio.reduce((a,b)=>a+b,0):null;
    const pdfTotal=p===null&&bp===null?null:(p||0)+(bp||0);
    return [t,null,null,null,si,sb,st,c,p,null,bp,pdfTotal];
  }
  const inMonth=()=>periodRows.filter(r=>el('month').value==='all'||r.d.startsWith(el('month').value));
  const interval=rows=>date(rows[0].d)+' a '+date(rows.at(-1).d);
  function refreshWeeks(){
    options(el('week'),[['all','Todas as semanas'],...group(periodRows.filter(row=>el('month').value==='all'||row.d.startsWith(el('month').value)),r=>r.w).map(([w,rs])=>[w,w+' · '+interval(rs)])]);
  }
  const bioArchiveByMonth={'2026-06':'june','2026-07':'july','2026-10':'october'};
  function evidence(key,label){
    if(!key || label==='—') return label;
    if(!Object.hasOwn(attachmentNames,key)) return label;
    return referenceLink(key,label);
  }
  function fillCell(cell,value){
    if(typeof value==='string') cell.textContent=value;
    else cell.append(value);
  }
  function table(node,labels,lines){
    const t=document.createElement('table'), head=t.createTHead().insertRow();
    t.className='waste-table';
    for(const label of labels){const th=document.createElement('th');th.scope='col';fillCell(th,label);head.append(th)}
    const body=t.createTBody();
    for(const line of lines){
      const tr=body.insertRow();
      for(const value of line){fillCell(tr.insertCell(),value)}
    }
    node.replaceChildren(t);
    return body;
  }
  function renderCollectionSchedule(){
    if(!annual||!crmTriage) return;
    const monthFilter=el('scheduleMonth');
    const companies=['Indicom','Bioreverse'];
    const weekday=new Intl.DateTimeFormat('pt-BR',{weekday:'short',timeZone:'UTC'});
    const end=annual.cutoff<crmTriage.cutoff?annual.cutoff:crmTriage.cutoff;
    const dayMap=new Map(data.filter(row=>row.crm_triage&&row.d>=crmTriage.start&&row.d<=end).map(row=>[row.d,{
      day:row.d,week:row.w,triaged:row.crm_triage[0],documented:[null,null]
    }]));
    for(const [index,source] of [archive.indicom,archive.bioreverse].entries()){
      for(const entry of source){
        const [day,week]=entry;
        const amount=index===0?entry[4]:entry[3];
        if(!day||day<crmTriage.start||day>end||amount==null) continue;
        if(!dayMap.has(day)) dayMap.set(day,{day,week,triaged:null,documented:[null,null]});
        const weights=dayMap.get(day).documented;
        weights[index]=(weights[index]??0)+amount;
      }
    }
    const days=[...dayMap.values()].sort((a,b)=>a.day.localeCompare(b.day));
    for(const row of days){
      row.calendarDay=new Date(row.day+'T12:00:00Z');
      const dayNumber=row.calendarDay.getUTCDay();
      row.expected=dayNumber===0?null:(dayNumber%2===1?0:1);
    }
    let nextIndicom=null;
    for(let i=days.length-1;i>=0;i--){
      const row=days[i];
      if(row.documented[0]>0) nextIndicom=row;
      if(row.expected===1&&!(row.documented[1]>0)) row.coverage=nextIndicom;
    }
    options(monthFilter,[['all','Todos os meses'],...annual.months.map(([month])=>[month,monthName(month)])]);
    const sumWeights=values=>{
      const available=values.filter(value=>value!=null);
      return available.length?available.reduce((a,b)=>a+b,0):null;
    };
    const renderSchedule=()=>{
      const scoped=days.filter(row=>monthFilter.value==='all'||row.day.startsWith(monthFilter.value));
      table(el('scheduleSummary'),['Coletora','Dias com peso na escala','Dias com peso fora da escala','Peso na escala (kg)','Peso fora da escala (kg)','Triagem nos dias coincidentes (kg)','Coletora nos dias coincidentes (kg)'],companies.map((company,index)=>{
        const on=scoped.filter(row=>row.expected===index&&row.documented[index]>0);
        const off=scoped.filter(row=>row.expected!==index&&row.documented[index]>0);
        const pairs=on.filter(row=>row.triaged!=null);
        return [company,String(on.length),String(off.length),kg(sumWeights(on.map(row=>row.documented[index]))),kg(sumWeights(off.map(row=>row.documented[index]))),
          kg(sumWeights(pairs.map(row=>row.triaged))),kg(sumWeights(pairs.map(row=>row.documented[index])))];
      }));
      const gaps=scoped.filter(row=>row.expected===1&&!(row.documented[1]>0));
      el('scheduleGapTitle').textContent='Lacunas da Bioreverse · '+gaps.length+' dias';
      if(gaps.length){
        table(el('scheduleGaps'),['Data prevista','Semana ISO','Triagem GAO (kg)','Registro da Bioreverse','Coleta Indicom para conferir','Peso dessa coleta Indicom (kg)'],gaps.map(row=>[
          date(row.day),row.week,kg(row.triaged),row.documented[1]===0?'Peso zero':'Sem registro',
          row.coverage?date(row.coverage.day)+(row.coverage.day===row.day?' · mesmo dia':''):'Sem coleta Indicom posterior no recorte',
          kg(row.coverage?.documented[0]??null)
        ]));
      }else{
        el('scheduleGaps').textContent='Nenhuma lacuna no recorte.';
      }
      table(el('scheduleDays'),['Data','Semana ISO','Dia','Coletora prevista','Triagem GAO (kg)','Indicom · PDF (kg)','Bioreverse · planilha (kg)','Coletora prevista − triagem (kg)','Conferência'],scoped.map(row=>{
        const off=row.documented.flatMap((value,index)=>index!==row.expected&&value>0?[companies[index]]:[]);
        const expectedWeight=row.expected==null?null:row.documented[row.expected];
        const delta=row.triaged!=null&&expectedWeight>0?expectedWeight-row.triaged:null;
        const notes=[];
        if(off.length) notes.push('Fora da escala: '+off.join(', '));
        if(row.triaged==null) notes.push('Sem peso de triagem');
        if(row.expected===1&&!(expectedWeight>0)){
          notes.push(row.documented[1]===0?'Bioreverse com peso zero':'Bioreverse sem registro');
          if(row.coverage) notes.push('Conferir cobertura Indicom em '+date(row.coverage.day));
        }else if(row.expected===0&&!(expectedWeight>0)) notes.push('Indicom sem peso positivo');
        return [date(row.day),row.week,weekday.format(row.calendarDay),companies[row.expected]??'Sem coleta prevista',kg(row.triaged),...row.documented.map(kg),
          kg(delta),notes.join(' · ')||'Data coincidente'];
      }));
    };
    monthFilter.onchange=renderSchedule;
    renderSchedule();
  }
  function renderTriageRates(){
    if(!annual||!crmTriage) return;
    const end=annual.cutoff<crmTriage.cutoff?annual.cutoff:crmTriage.cutoff;
    const crmDays=data.filter(row=>row.crm_triage&&row.d>=crmTriage.start&&row.d<=end);
    const weight=(rows,index)=>{
      const measured=rows.map(row=>row.crm_triage[index]).filter(value=>value!=null);
      return measured.length?measured.reduce((a,b)=>a+b,0):null;
    };
    const percent=(value,base)=>value!=null&&base>0?nf.format(value/base*100)+'%':'—';
    const signed=(value,format)=>value==null?'—':(value>0?'+':'')+format(value);
    const closure=(days,indicom,bioreverse)=>{
      const waste=weight(days,0),base=weight(days,1);
      const collected=indicom==null&&bioreverse==null?null:(indicom??0)+(bioreverse??0);
      const delta=waste!=null&&collected!=null?collected-waste:null;
      const partial=indicom==null||bioreverse==null;
      const within=waste>0&&delta!=null&&Math.abs(delta)*100<=waste*5;
      const status=waste==null||collected==null?'Sem base para comparar':waste<=0?'Lixo GAO zerado'
        :partial?'Conferência parcial':within?'Dentro da tolerância':'Fora da tolerância';
      return {waste,base,collected,delta,status};
    };
    const metrics=(days,indicom,bioreverse)=>{
      const {waste,base,collected,delta,status}=closure(days,indicom,bioreverse);
      return [kg(base),percent(waste,base),percent(bioreverse,base),percent(indicom,base),percent(collected,base),
        signed(delta,kg),signed(delta,value=>percent(value,waste)),status];
    };
    const labels=['Peso total triado (kg)','Lixo GAO','Bioreverse','Indicom','Soma das coletoras','Diferença (kg)','Desvio sobre lixo GAO','Situação'];
    const sumDocumentColumn=i=>{
      const weights=annual.months.map(row=>row[i]).filter(weight=>weight!=null);
      return weights.length?weights.reduce((total,weight)=>total+weight,0):null;
    };
    const indicom=sumDocumentColumn(1),bioreverse=sumDocumentColumn(5);
    const summary=closure(crmDays,indicom,bioreverse);
    const cards=[
      ['Lixo triado GAO',kg(summary.waste)+' kg'],
      ['Indicom + Bioreverse',kg(summary.collected)+' kg'],
      ['Desvio sobre lixo GAO',signed(summary.delta,value=>percent(value,summary.waste))],
      ['Fechamento',summary.status]
    ];
    el('closureCards').replaceChildren(...cards.map(([label,value])=>{
      const card=document.createElement('div');
      card.className='waste-kpi';
      const caption=document.createElement('span');
      caption.textContent=label;
      const amount=document.createElement('strong');
      amount.textContent=value;
      card.append(caption,amount);
      return card;
    }));
    el('closureRange').textContent=summary.waste>0?'Acumulado até '+date(end)+' · Faixa aceitável de '+kg(summary.waste*.95)+' a '+kg(summary.waste*1.05)+' kg.':'';
    const monthly=table(el('ratesMonths'),['Mês',...labels],[
      ...annual.months.map(row=>[monthName(row[0]),...metrics(crmDays.filter(day=>day.d.startsWith(row[0])),row[1],row[5])]),
      ['Acumulado até '+date(end),...metrics(crmDays,indicom,bioreverse)]
    ]);
    monthly.lastElementChild.className='total';
    table(el('ratesWeeks'),['Mês','Semana ISO',...labels],annual.weeks.map(row=>[
      monthName(row[0]),row[1],...metrics(crmDays.filter(day=>day.d.startsWith(row[0])&&day.w===row[1]),row[2],row[6])
    ]));
  }
  function renderAnnual(){
    if(!archive) return;
    renderTriageRates();
    renderCollectionSchedule();
    el('annualCutoff').textContent='Documentos disponíveis até '+date(annual.cutoff)+'. Os pesos em conferência aparecem nas colunas de pendências.';
    const triaged=data.filter(row=>row.d.startsWith('2026-')&&row.v[0]!=null);
    const totalTriaged=sum(triaged,0);
    el('annualTriage').textContent=triaged.length
      ?(crmTriage?'CRM GAO · Triagem: ':'Triagem GAO: ')+kg(totalTriaged)+' kg registrados de '+date(triaged[0].d)+' a '+date(triaged.at(-1).d)+(crmTriage?'. Consulta até '+date(crmTriage.cutoff)+'.':'.')
      :'Sem dados de triagem GAO no ano.';
    const monthWeight=key=>sum(triaged.filter(row=>row.d.startsWith(key)),0);
    const labels=['Triagem GAO (kg)','PDFs Indicom (kg)','Indicom · lote validado (kg)','Indicom · histórico anterior (kg)',
      'Indicom · possível duplicidade (kg)','Bioreverse · fornecedor (kg)','Bioreverse · histórico ou MTR-GO recebido (kg)',
      'Bioreverse · sem comprovante por coleta (kg)','PDFs Indicom indisponíveis','Registros somente GAO'];
    const metrics=row=>[...row.slice(0,7).map(kg),...row.slice(7,9).map(String)];
    const total=Array.from({length:9},(_,i)=>annual.months.reduce((sum,row)=>sum+(row[i+1]??0),0));
    const monthly=table(el('annualMonths'),['Mês',...labels,'Cobertura'],[
      ...annual.months.map(([month,...row])=>[monthName(month),kg(monthWeight(month)),...metrics(row),row[9]??'—']),
      ['Acumulado',kg(totalTriaged),...metrics(total),'Até '+date(annual.cutoff)]
    ]);
    monthly.lastElementChild.className='total';
    table(el('annualWeeks'),['Mês','Semana ISO',...labels],annual.weeks.map(([month,week,...row])=>[monthName(month),week,kg(sum(triaged.filter(record=>record.d.startsWith(month)&&record.w===week),0)),...metrics(row)]));
    table(el('annualIndicom'),['Data','Semana ISO','MTR','OS','Peso (kg)','Conferência','PDF de origem'],
      archive.indicom.map(([day,week,mtr,os,weight,status,file])=>[date(day),week,mtr,os??'—',kg(weight),status,file??'—']));
    table(el('annualBio'),['Data','Semana ISO','NF','Peso do fornecedor (kg)','Conferência','Linha na planilha'],
      archive.bioreverse.map(([day,week,nf,weight,status,line])=>[day?date(day):'—',week??'—',nf??'—',kg(weight),status,String(line)]));
  }
  function renderIndcom(){
    const month=el('month').value;
    const lines=indcomAudit.filter(([m])=>month==='all'||m===month).map(([m,est,doc,source,status])=>{
      const v=values(periodRows.filter(r=>r.d.startsWith(m)));
      const diff=est===null||doc===null?null:est-doc;
      const sourceKey=m==='2026-10'?'indcomInvoice':m==='2026-11'?'workbook':'indcom';
      return [monthName(m)+(m==='2026-11'?' · parcial':''),evidence('indcomFinance',kg(est)),kg(doc),diff>0?'+'+kg(diff):kg(diff),
        evidence(sourceKey,source),evidence('indcom',kg(v[8])),evidence('workbook',kg(v[4])),
        m==='2026-11' && v[8]!=null ? 'Peso documental: '+kg(v[8])+' kg. A apuração SEMAND segue parcial.' : status];
    });
    if(!lines.length){el('indcom').textContent='Sem conciliação INDCOM neste mês.';return}
    const body=table(el('indcom'),['Mês da coleta','Estimado pelo valor','Apurado','Diferença','Fonte da apuração','PDFs','SEMAND','Resultado'],lines);
    for(const row of body.rows){
      const delta=row.cells[3];
      delta.className=delta.textContent.startsWith('+')?'pos':delta.textContent.startsWith('-')?'neg':'';
    }
  }
  const bioTitles=billingTitles.map(([due,cents,inOriginalTotal])=>[competenceFor(due),due,cents,inOriginalTotal]);
  function renderBioFinance(){
    const estimate = cents => kg(cents / 1.70);
    const lines = bioTitles.map(([month,due,cents,inOriginalTotal])=>{
      const pdf = values(data.filter(r=>r.d.startsWith(month)))[10];
      return [monthName(month),date(due),evidence('bioFinance','R$ '+kg(cents)),estimate(cents),evidence(bioArchiveByMonth[month],kg(pdf)),
        month==='2026-09'?evidence('bioInvoice','NF 26748 e vencimento'):'Mês anterior ao vencimento',
        inOriginalTotal?'Incluído no total anterior':'Título adicional'];
    });
    const original = bioTitles.filter(row=>row[3]).reduce((total,row)=>total+row[2],0);
    const additional = bioTitles.filter(row=>!row[3]).reduce((total,row)=>total+row[2],0);
    lines.push(['Total anterior','','R$ '+kg(original),estimate(original),'','','']);
    lines.push(['Títulos adicionais','','R$ '+kg(additional),estimate(additional),'','','']);
    const body=table(el('bioFinance'),['Competência','Vencimento','Valor do título','Estimado (kg)','Peso documental (kg)','Base da competência','Composição do total'],lines);
    body.rows[body.rows.length-2].className='total';
    body.lastElementChild.className='total';
  }
  const sourceCache=new Map();
  function sourceRecords(name){
    if(!sourceCache.has(name)){
      sourceCache.set(name,loadSource(name).catch(error=>{sourceCache.delete(name);throw error;}));
    }
    return sourceCache.get(name);
  }
  const sourceDetails={
    0:{name:'triagem',headers:['Data','Comanda','Cliente','Sequência','Hora da triagem','Equipe','Bruto (kg)','Líquido (kg)','Linha original'],
      row:r=>[date(r[0]),r[1],r[2],r[3],r[4],r[5],kg(r[6]),kg(r[7]),r[8]]},
    6:{name:'semand',headers:['Data de referência','MTR','Transportadora','Fluxo','Situação','CDF','Indicado (kg)','Recebido (kg)','Considerado (kg)'],
      include:r=>['Recebido','Salvo','Lançado no Histórico'].includes(r[4]),
      row:r=>[date(r[0]),r[1],r[2],r[3],r[4],r[5]??'—',kg(r[6]),kg(r[7]),kg(r[4]==='Recebido'?r[7]:r[6])]},
  };
  let detailRequest=0;
  async function openDetail(id,label,weight,selected,pdfs){
    const request=++detailRequest;
    const dialog=el('detail'),status=el('detailStatus'),container=el('detailRows'),filter=el('detailFilter'),search=el('detailSearch');
    el('detailTitle').textContent=label+' · '+weight;
    const month=el('month').selectedOptions[0].textContent;
    const week=el('week').selectedOptions[0].textContent;
    el('detailPeriod').textContent=selectedDay?date(selectedDay):id==='bio'?month+' · competência mensal completa':month+' · '+week;
    status.textContent='Carregando registros…';
    container.replaceChildren();
    filter.hidden=true;
    search.value='';
    dialog.showModal();
    try{
      let headers,lines;
      const source=sourceDetails[id];
      if(id===0&&crmTriage){
        headers=['Data','Semana ISO','Lixo triado (kg)','Total da triagem (kg)','% de lixo','Situação'];
        lines=selected.filter(row=>row.crm_triage).map(row=>{
          const [waste,total]=row.crm_triage;
          return [date(row.d),row.w,kg(waste),kg(total),waste!==null&&total>0?nf.format(waste/total*100)+'%':'—',
            waste===null?'Sem lançamento no CRM':'CRM GAO · Triagem'];
        });
      }else if(source){
        const dates=new Set(selected.map(r=>r.d));
        headers=source.headers;
        const origin=id===6
          ? [...(semandRecords ?? await sourceRecords(source.name).catch(()=>[])),...liveSemad]
          : await sourceRecords(source.name);
        lines=origin.filter(r=>dates.has(r[0])&&(!source.include||source.include(r))).map(source.row);
      }else if(id===8||id===10||id===11){
        headers=['Data','Semana ISO','Empresa','Manifesto ou arquivo','OS','Peso (kg)'];
        lines=pdfs().filter(row=>id===11||row[2]===(id===8?'INDCOM':'BIOREVERSE'));
      }
      if(!dialog.open||request!==detailRequest) return;
      const searchable=lines.map(row=>row.map(value=>value?.textContent??String(value)).join(' ').toLocaleLowerCase('pt-BR'));
      const renderRows=()=>{
        const term=search.value.trim().toLocaleLowerCase('pt-BR');
        const visible=term?lines.filter((_,index)=>searchable[index].includes(term)):lines;
        status.textContent=visible.length?visible.length+' registro(s) no recorte.':'Nenhum registro encontrado neste recorte.';
        if(visible.length) table(container,headers,visible);
        else container.replaceChildren();
      };
      filter.hidden=lines.length<2;
      search.oninput=renderRows;
      renderRows();
    }catch(error){if(dialog.open&&request===detailRequest) status.textContent=error.message;}
  }
  function detailCard(card,id,label,weight,selected,pdfs){
    card.type='button';
    card.classList.add('waste-audit-detail-card');
    card.setAttribute('aria-label',label+', '+weight+'. Ver registros de origem.');
    card.setAttribute('aria-haspopup','dialog');
    const action=document.createElement('small');
    action.className='waste-audit-card-action';
    action.textContent='Ver origem';
    card.append(action);
    card.onclick=()=>openDetail(id,label,weight,selected,pdfs);
    return card;
  }

  const showWeek=value=>value?.replace(/^(\d{4})-S(\d+)$/,'S$2/$1')??'—';
  const signed=(value,format)=>value==null?'—':(value>0?'+':'')+format(value);
  const removedMtrs=new Set(liveCollections?.deleted??[]);
  const mtrAttachments=new Map((liveCollections?.entries??[]).filter(row=>row.mtrAttachment?.path&&!removedMtrs.has(row.id))
    .map(row=>[((row.environmentSystem||'SEMAD').toUpperCase()+':'+String(row.environmentProtocol??'').trim()),row.mtrAttachment]));
  const archiveKey=(carrier,day,protocol)=>carrier+':'+day+':'+protocol;
  const documentPackages=new Map([
    ...(archive?.indicom??[]).filter(([, , , , , ,file])=>file)
      .map(([day,,protocol])=>[archiveKey('INDCOM',day,protocol),'indcom']),
    ...data.filter(row=>row.bio?.[0]&&bioArchiveByMonth[row.d.slice(0,7)])
      .map(row=>[archiveKey('BIOREVERSE',row.d,row.bio[0]),bioArchiveByMonth[row.d.slice(0,7)]]),
  ]);
  function mtrEvidence(item) {
    const protocol=String(item.protocol??'');
    const attachment=mtrAttachments.get((item.system||'SEMAD')+':'+protocol);
    if(attachment&&globalThis.GAO_WASTE_DOCUMENTS?.download){
      const link=document.createElement('button');
      link.type='button';
      link.textContent=protocol+' · PDF';
      link.onclick=async()=>{
        const status=el('detailDownloadStatus');
        status.textContent='Preparando documento…';
        try{await globalThis.GAO_WASTE_DOCUMENTS.download(attachment.path,attachment.name);status.textContent='Documento enviado para download.';}
        catch(error){status.textContent=error.message;}
      };
      return link;
    }
    const key=documentPackages.get(archiveKey(item.carrier,item.date,protocol));
    return key&&attachmentNames[key]?evidence(key,protocol+' · pacote de origem'):protocol?protocol+' · PDF não vinculado':'Sem protocolo';
  }
  let reportUrl=null;
  let reportSequence=0;
  function clearReportDownload(){
    reportSequence++;
    if(reportUrl) URL.revokeObjectURL(reportUrl);
    reportUrl=null;
    const link=el('report-download');
    link.removeAttribute('href');
    link.hidden=true;
    el('report-status').textContent='';
  }
  const reportClock=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'});
  const reportStart=el('report-start'),reportEnd=el('report-end');
  const latestReportRecord=[...periodRows.map(row=>row.d),...events.map(row=>row.date)]
    .filter(day=>day<=reportClock.format(new Date())).sort().at(-1);
  if(latestReportRecord){
    reportStart.value=latestReportRecord.slice(0,7)+'-01';
    reportEnd.value=latestReportRecord;
  }
  reportStart.max=reportEnd.max=reportClock.format(new Date());
  reportStart.oninput=reportEnd.oninput=clearReportDownload;
  el('report-pdfs').onchange=clearReportDownload;
  el('report-build').onclick=async()=>{
    clearReportDownload();
    const sequence=reportSequence;
    const button=el('report-build');
    const status=el('report-status');
    button.disabled=true;
    status.textContent='Preparando relatório…';
    try{
      const runDate=reportClock.format(new Date());
      const start=reportStart.value, end=reportEnd.value;
      let range;
      try{range=wasteReportDateRange(start,end,runDate);}
      catch(error){status.textContent=error.message;return;}
      const inScope=range.includes;
      const scoped=periodRows.filter(row=>inScope(row.d)).sort((a,b)=>a.d.localeCompare(b.d));
      const period=date(start)+' a '+date(end);
      const scopedMtrs=live.filter(item=>inScope(item.date));
      const cutoff=scopedMtrs.map(item=>item.date).sort().at(-1);
      const costRows=cutoff ? scoped.filter(row=>row.d<=cutoff) : [];
      const costs=estimatedCostPerTriagedKg(costRows,scopedMtrs);
      const includePdfs=el('report-pdfs').checked;
      const manifests=events.filter(item=>inScope(item.date))
        .sort((a,b)=>a.date.localeCompare(b.date)||a.carrier.localeCompare(b.carrier))
        .map(item=>{
          const attachment=mtrAttachments.get((item.system||'SEMAD')+':'+String(item.protocol??''));
          const key=documentPackages.get(archiveKey(item.carrier,item.date,String(item.protocol??'')));
          return {...item,attachment,packageName:attachmentNames[key]};
        });
      const model={
        period,runDate,dates:scoped.length?'Registros de '+interval(scoped):'Sem registros no recorte',
        totals:{
          mtr:costs.total,triaged:costs.triaged??sumRecorded(scoped.map(row=>row.crm_triage?.[1])),
          perKg:costs.perKg,target:WASTE_COST_TARGET,
          note:cutoff?'Os pesos usados no custo vão até '+date(cutoff)+', data do último MTR no recorte.':'Nenhum MTR lançado no recorte.'
        },
        spending:wasteReportSpending({payments,events:live.map(item=>({...item,weight:Math.round(item.weight*100)})),
          budgets:budgetByMonth,start,end,runDate}),
        comparison:collectionDivergences(intervals.filter(row=>inScope(row.date))
          .map(row=>range.coversInterval(row)?row:{...row,gaoWaste:null})).weekly,
        weekly:weeklyMtrCosts(costRows,scopedMtrs,liveWeek),
        manifests,includePdfs,sourceCutoffs:{crm:crmTriage?.cutoff,payments:payments?.snapshot}
      };
      if(includePdfs){
        const readPdf=globalThis.GAO_WASTE_DOCUMENTS?.read;
        if(readPdf)model.pdfs=await embedWasteReportPdfs(manifests,readPdf);
      }
      if(sequence!==reportSequence||!root.isConnected)return;
      reportUrl=URL.createObjectURL(new Blob([renderWasteManagementReport(model)],{type:'text/html;charset=utf-8'}));
      const link=el('report-download');
      link.href=reportUrl;
      link.download='Relatorio_Residuos_GAO_'+start+'_a_'+end+'.html';
      link.hidden=false;
      status.textContent='Relatório pronto para baixar.';
    }catch{
      if(sequence===reportSequence)status.textContent='Não foi possível gerar o relatório. Tente novamente.';
    }finally{
      button.disabled=false;
    }
  };
  function prepareAudit(title,period,description){
    ++detailRequest;
    el('detailTitle').textContent=title;
    el('detailPeriod').textContent=period;
    el('detailStatus').textContent=description;
    el('detailDownloadStatus').textContent='';
    el('detailFilter').hidden=true;
    el('detailSearch').value='';
    el('detailRows').replaceChildren();
    return el('detailRows');
  }
  function auditTable(target,heading,headers,lines){
    const title=document.createElement('h4');
    title.textContent=heading;
    const wrap=document.createElement('div');
    wrap.className='waste-audit-scroll';
    table(wrap,headers,lines);
    target.append(title,wrap);
  }
  const perKg=cost=>formatWasteCostCents(cost,'—');
  const paidText=paid=>paid==null?'—':currency.format(paid/100);
  const asKg=value=>value==null?'Sem registro':kg(value)+' kg';
  function costTargetText(cost){
    const gap=cost==null?null:Math.abs(cost-WASTE_COST_TARGET);
    return wasteCostTargetStatus(cost)+' · Meta '+perKg(WASTE_COST_TARGET)+
      (gap ? ' · Diferença '+perKg(gap) : '');
  }
  let activeCostSeries=null;
  function costPeriods(rows){
    return group(rows,row=>row.d.slice(0,7)).sort(([a],[b])=>a.localeCompare(b));
  }

  function openCostAudit(rows,series,period,context=null){
    const audit=operatingMetrics(rows,payments,false,live);
    const {cost,titles,amount,costWeight,estimated,estimates}=perSeries(audit,series);
    const formula=cost==null?'Custo por kg indisponível para esta competência.':
      paidText(amount)+' ÷ '+asKg(costWeight)+' de roupa triada na GAO (CRM) = '+perKg(cost)+
      '. '+(estimated?'Inclui valores estimados pelos MTRs.':'Base de baixas confirmadas.');
    const target=prepareAudit(context?'Pesos e custo do período':costSeriesLabel(series)+' · '+perKg(cost),
      context?.period??period,context?.leading?'A linha do gráfico usa a estimativa dos MTRs e o peso de roupa triada no recorte selecionado.':formula);
    if(context?.leading) context.render(target);
    const title=document.createElement('h4');
    title.textContent='Custo por competência · '+period;
    const basis=document.createElement('p');
    basis.textContent=series===totalCostSeries?costTargetText(cost):'Custo de '+costSeriesLabel(series)+'. A meta se aplica ao total das coletoras.';
    target.append(title,basis);
    if(context&&!context.leading) context.render(target);
    const addTable=(...args)=>auditTable(target,...args);
    addTable('Cálculo por competência',['Competência','Roupa triada (kg)','Valor usado','Fonte do custo','Custo por kg'],costPeriods(rows).map(([month,days])=>{
      const metrics=operatingMetrics(days,payments,false,live);
      const values=perSeries(metrics,series);
      return [monthName(month),kg(values.amount==null?null:values.costWeight),paidText(values.amount),values.estimated?'Inclui estimativa pelos MTRs':values.amount==null?'Sem valor':'Baixas confirmadas',perKg(values.cost)];
    }));
    addTable('Pagamentos incluídos',['Competência','Empresa','Vencimento do título','Valor da baixa','Documento de origem'],
      titles.length?titles.map(({company,due,cents})=>[
        monthName(competenceFor(due)),company.label,date(due),paidText(cents),evidence(company.evidence,'Abrir extrato financeiro')
      ]):[['—','—','—','—','Sem baixa confirmada no recorte']]);

    if(estimates.length) addTable('MTRs usados na estimativa',['Data','Coletora','Protocolo / documento','Peso (kg)','Tarifa por kg','Estimativa'],
      estimates.map(item=>[date(item.date),item.carrier,mtrEvidence(item),kg(Math.round(item.weight*100)),
        item.rate==null?'Tarifa pendente':costFormat.format(item.rate),paidText(item.cents)]));
    const triage=document.createElement('details');
    const heading=document.createElement('summary');
    heading.textContent='Conferir os pesos diários da triagem';
    const crm=document.createElement('a');
    crm.href='https://crm.gao.com.br/';
    crm.target='_blank';
    crm.rel='noopener noreferrer';
    crm.textContent='Abrir CRM GAO para conferir na aba Triagem';
    const daily=document.createElement('div');
    daily.className='waste-audit-scroll';
    table(daily,['Data','Semana ISO','Roupa triada (kg)'],rows.filter(row=>row.crm_triage?.[1]!=null)
      .map(row=>[date(row.d),row.w,kg(row.crm_triage[1])]));
    triage.append(heading,crm,daily);
    target.append(triage);
    el('detail').showModal();
  }

  function showCostChart(rows,series,period,focus=false){
    activeCostSeries=series;
    const chart=el('costChart'),bars=el('costBars');
    el('costChartTitle').textContent='Custo por kg de roupa triada · '+costSeriesLabel(series);
    const points=costPeriods(rows).map(([month,days])=>({
      month,days,...perSeries(operatingMetrics(days,payments,false,live),series)
    }));
    const withTarget=series===totalCostSeries;
    el('costChartHint').textContent=(withTarget?'Linha tracejada · meta de '+perKg(WASTE_COST_TARGET)+'. ':'')+
      'Clique em um mês para abrir o cálculo, os pesos e as fontes.';
    const max=Math.max(withTarget?WASTE_COST_TARGET:0.001,...points.map(point=>point.cost??0))*1.1;
    bars.replaceChildren(...points.map(({month,days,cost,estimated,costWeight})=>{
      const bar=document.createElement('button');
      bar.type='button';
      bar.className='waste-kpi waste-audit-detail-card wa-cost-point';
      const label=document.createElement('span');
      label.textContent=monthName(month);
      const summary=document.createElement('small');
      summary.textContent=estimated?'Inclui estimativa dos MTRs':'';
      label.append(summary);
      const track=document.createElement('span');
      track.className='wa-cost-track';
      track.setAttribute('aria-hidden','true');
      const mark=document.createElement('i');
      mark.style.left=(WASTE_COST_TARGET/max*100)+'%';
      const fill=document.createElement('span');
      fill.style.width=((cost??0)/max*100)+'%';
      fill.className=withTarget&&cost>WASTE_COST_TARGET?'wa-cost-over':'';
      track.append(fill);
      if(withTarget) track.append(mark);
      const value=document.createElement('strong');
      value.textContent=cost==null?'Sem custo':perKg(cost);
      const status=document.createElement('small');
      status.textContent=cost==null?'Sem base para comparar':(withTarget?wasteCostTargetStatus(cost)+' · ':'')+asKg(costWeight)+' CRM';
      value.append(status);
      bar.setAttribute('aria-label',monthName(month)+' · '+(cost==null?'Sem custo':perKg(cost))+' · '+status.textContent+' · Abrir conferência');
      bar.onclick=()=>openCostAudit(days,series,monthName(month),monthContext(month,days));
      bar.append(label,track,value);
      return bar;
    }));
    if(!points.length) bars.textContent='Sem registros no período selecionado.';
    el('costChartBack').hidden=el('month').value==='all';
    el('costChartBack').onclick=()=>navigatePeriod('all','all');
    el('costChartAudit').onclick=()=>openCostAudit(rows,series,period);
    el('chart').hidden=true;
    chart.hidden=false;
    if(focus){
      chart.focus({preventScroll:true});
      chart.scrollIntoView({block:'start'});
    }
  }

  function closeCostChart(){
    activeCostSeries=null;
    el('costChart').hidden=true;
    el('chart').hidden=false;
  }
  el('costChartClose').onclick=closeCostChart;

  const budgetForm=el('budgetForm');
  function fillBudget(){
    const cents=budgetByMonth.get(budgetForm.elements.month.value);
    budgetForm.elements.ceiling.value=cents==null?'':(cents/100).toFixed(2);
    el('budgetStatus').textContent='';
  }
  budgetForm.elements.month.onchange=fillBudget;
  el('budgetClose').onclick=()=>el('budgetDialog').close();
  el('editBudget').hidden=budgets===null||!saveBudget;
  el('editBudget').onclick=()=>{
    budgetForm.elements.month.value=el('month').value==='all'?(months.at(-1)??''):el('month').value;
    fillBudget();
    el('budgetDialog').showModal();
  };
  budgetForm.onsubmit=async event=>{
    event.preventDefault();
    const controls=[...budgetForm.elements];
    if(controls.some(control=>control.disabled))return;
    const month=budgetForm.elements.month.value;
    const cents=Math.round(Number(budgetForm.elements.ceiling.value)*100);
    controls.forEach(control=>{control.disabled=true;});
    el('budgetStatus').textContent='Salvando…';
    try{
      await saveBudget(month,cents);
      budgetByMonth.set(month,cents);
      render();
      el('budgetStatus').textContent='Orçamento salvo.';
    }catch(error){el('budgetStatus').textContent=error.message;}
    finally{controls.forEach(control=>{control.disabled=false;});}
  };

  function openMtrAudit(items,period){
    const total=sumRecorded(items.map(item=>item.cents));
    const pending=items.filter(item=>item.cents==null).length;
    const target=prepareAudit('Coletas e valor estimado',period,
      (total==null?'Sem valor estimado.':paidText(total)+' · soma dos MTRs com tarifa.')+
      (pending?' '+pending+' sem tarifa.':''));
    appendMtrAudit(target,items);
    el('detail').showModal();
  }
  function appendMtrAudit(target,items){
    if(items.length) auditTable(target,'MTRs do recorte',['Data','Coletora','Protocolo / documento','Peso (kg)','Tarifa por kg','Estimativa'],
      items.map(item=>[date(item.date),item.carrier,mtrEvidence(item),kg(Math.round(item.weight*100)),
        item.rate==null?'Tarifa pendente':costFormat.format(item.rate),paidText(item.cents)]));
  }
  function openWeightAudit(details,period,issuesOnly=false){
    const target=prepareAudit('Coletoras × lixo GAO',period,
      'Desvio = total das coletoras − lixo registrado pela GAO no intervalo entre coletas.');
    appendWeightAudit(target,details,issuesOnly);
    el('detail').showModal();
  }
  function appendWeightAudit(target,details,issuesOnly=false){
    const finding=row=>row.pendingEvidence?'Comprovante a conferir':row.delta==null?'Base incompleta':
      row.gaoWaste===0?'GAO zerado · conferir':row.outside?'Fora de ±5%':'Dentro de ±5%';
    const lines=details.map(row=>{
      const documents=document.createElement('div');
      for(const item of row.items) {
        const line=document.createElement('div');
        line.append(item.carrier+' · ',mtrEvidence(item));
        documents.append(line);
      }
      return [row.start?date(row.start):'Início a conferir',date(row.date),...row.weights.map(kg),
        kg(row.collected),kg(row.gaoWaste),signed(row.delta,kg),signed(row.rate,value=>rateFormat.format(value)),finding(row),documents];
    });
    if(lines.length){
      const label=document.createElement('label');
      const filter=document.createElement('input');
      filter.type='checkbox';
      filter.checked=issuesOnly;
      label.append(filter,' Somente fora de ±5% ou a conferir');
      target.append(label);
      const list=document.createElement('div');
      target.append(list);
      const render=()=>{
        list.replaceChildren();
        const visible=filter.checked?lines.filter((_,index)=>details[index].outside||details[index].delta==null||details[index].gaoWaste===0):lines;
        if(visible.length) auditTable(list,'Coletas do recorte',['De','Até','Indicom (kg)','Bioreverse (kg)','Total (kg)','GAO (kg)','Desvio (kg)','Desvio (%)','Situação','Documentos'],visible);
        else list.textContent='Nenhuma coleta fora da faixa ou a conferir no recorte.';
      };
      filter.onchange=render;
      render();
    }else {
      const note=document.createElement('p');
      note.textContent='Sem coletas registradas neste recorte.';
      target.append(note);
    }
  }
  function monthContext(month,rows){
    return {
      period:monthName(month),
      render(target){
        const covered=collectionDivergences(intervals.filter(item=>item.date.startsWith(month))).details;
        const note=document.createElement('p');
        note.textContent='Roupa triada registrada na GAO (CRM): '+asKg(sumRecorded(rows.map(row=>row.crm_triage?.[1])))+'.';
        target.append(note);
        appendWeightAudit(target,covered);
      }
    };
  }
  function chartPeriodFilter(level,[month,week,day]){
    if(level==='month') return date=>date.startsWith(month);
    if(level==='week') return date=>(month==='all'||date.startsWith(month))&&liveWeek(date)===week;
    return date=>date===day;
  }
  function chartTriageCost(level,selection){
    if(level==='month') return monthlyWasteTriageCost(selection[0],annual?documented:data,live,payments,billingTitles,crmTriage?.latest_sorted_day_partial?crmTriage.latest_sorted_day:null);
    const inPeriod=chartPeriodFilter(level,selection);
    const items=live.filter(item=>inPeriod(item.date));
    const rows=data.filter(row=>inPeriod(row.d));
    return estimatedCostPerTriagedKg(rows,items);
  }
  function appendChartTriageCost(target,series,items){
    const heading=document.createElement('h4');
    heading.textContent='Custo por kg de roupa triada';
    const note=document.createElement('p');
    if(series.perKg!=null) note.textContent=paidText(series.total)+(series.sources?'':' de MTRs')+' ÷ '+asKg(series.triaged)+
      ' de roupa triada (GAO · CRM) = '+formatWasteCostCents(series.perKg)+'. '+
      wasteCostTargetStatus(series.perKg)+' de '+formatWasteCostCents(WASTE_COST_TARGET)+'.';
    else {
      const gaps=[];
      if(series.unrated) gaps.push(series.unrated+' MTR(s) sem tarifa');
      if(series.missingDays) gaps.push(series.missingDays+' dia(s) de coleta sem triagem no CRM');
      note.textContent=gaps.length?'Custo por kg indisponível. '+gaps.join(' · ')+'.':
        'Custo por kg indisponível. Confira se há MTR e peso triado no período.';
    }
    target.append(heading,note);
    if(series.sources){
      auditTable(target,'Origem do valor na competência',['Coletora','Valor','Fonte'],
        series.sources.map(item=>[item.company,paidText(item.cents),item.evidence?evidence(item.evidence,item.label):item.label]));
      if(series.missing.length||series.dayLimit){
        const coverage=document.createElement('p');
        coverage.textContent=[
          series.missing.length?'Valor parcial · sem custo apurado de '+series.missing.join(' e ')+'.':'',
          series.dayLimit?'Recorte de dias completos anterior a '+date(series.dayLimit)+'.':''
        ].filter(Boolean).join(' ');
        target.append(coverage);
      }
    }
    const wasteCost=collectionWasteCost(items);
    if(wasteCost.perKg!=null){
      const alternate=document.createElement('p');
      alternate.className='waste-sub';
      alternate.textContent='Custo por kg de lixo coletado: '+formatWasteCostBRL(wasteCost.perKg)+
        ' · '+paidText(wasteCost.cost)+' ÷ '+asKg(wasteCost.waste)+' de lixo.';
      target.append(alternate);
    }
  }
  function openChartAudit(point,level,source,next){
    const inPeriod=chartPeriodFilter(level,next);
    const scope=point.label+(point.partial?' · período parcial':'');
    const financeMonths=new Set(point.rows.map(row=>row.d.slice(0,7)));
    const financeRows=(annual?documented:data).filter(row=>financeMonths.has(row.d.slice(0,7)));
    const financeScope=[...financeMonths].map(monthName).join(' + ');
    const context={
      period:scope,
      leading:true,
      render(target){
        appendChartTriageCost(target,point.triageCost,events.filter(item=>inPeriod(item.date)));
        if(level==='month'){
          const hospital=document.createElement('p');
          hospital.textContent='Resíduo hospitalar por kg de roupa hospitalar triada: '+
            (point.hospitalGrams==null?'dado indisponível. A categoria precisa estar identificada no resíduo e na triagem no mesmo período.':point.hospitalGrams.toLocaleString('pt-BR',{maximumFractionDigits:2})+' g/kg.');
          target.append(hospital);
          const sectorHeading=document.createElement('h4');
          sectorHeading.textContent='Triagem e resíduos por setor';
          target.append(sectorHeading);
          const unavailable='Dado indisponível';
          const sectorRows=['Hospitalar','Hoteleira'].map((label,index)=>{
            const base=index===0?point.triageCost.hospital:point.triageCost.hotel;
            const valid=base?.validated===true&&base?.samePeriod===true;
            const sorted=index===0?base?.hospitalSortedKg:base?.hotelSortedKg;
            const waste=index===0?base?.hospitalWasteKg:base?.hotelWasteKg;
            const cost=base?.costReais;
            const amount=value=>valid&&Number.isFinite(value)&&value>=0?value.toLocaleString('pt-BR',{maximumFractionDigits:2})+' kg':unavailable;
            return [label,amount(sorted),amount(waste),valid&&Number.isFinite(cost)&&cost>=0&&Number.isFinite(sorted)&&sorted>0?formatWasteCostCents(cost/sorted):unavailable];
          });
          const sectorTable=document.createElement('table');
          const sectorHead=sectorTable.createTHead().insertRow();
          for(const label of ['Setor','Roupa triada','Resíduo','Custo por kg triado']){
            const th=document.createElement('th');th.scope='col';th.textContent=label;sectorHead.append(th);
          }
          const sectorBody=sectorTable.createTBody();
          for(const values of sectorRows){
            const tr=sectorBody.insertRow();
            for(const value of values)tr.insertCell().textContent=value;
          }
          target.append(sectorTable);
        }
        const collected=sumRecorded(point.weights);
        const labels=['Indicom','Bioreverse','Total das coletoras','Lixo GAO','Roupa triada GAO (CRM)'];
        const metrics=[...point.weights,collected,point.triaged,point.totalSorted];
        auditTable(target,'Pesos do gráfico · '+({pdf:'documentos',semand:'SEMAND',triage:'triagem GAO'})[source],
          ['Indicador','Peso'],labels.map((label,index)=>[label,asKg(metrics[index])]));
        if(level!=='day'){
          const drill=document.createElement('button');
          drill.type='button';
          drill.textContent=level==='month'?'Ver semanas no gráfico':'Ver dias no gráfico';
          drill.onclick=()=>{el('detail').close();navigatePeriod(...next);el('chart').querySelector('.wa-chart-actions button')?.focus();};
          target.append(drill);
        }
        const details=collectionDivergences(intervals.filter(item=>inPeriod(item.date))).details;
        appendWeightAudit(target,details);
        const mtrs=live.filter(item=>inPeriod(item.date));
        appendMtrAudit(target,mtrs);
      }
    };
    openCostAudit(financeRows,totalCostSeries,financeScope,context);
  }
  function quickCard(title,value,caption){
    const node=document.createElement('article');
    node.className='waste-kpi wa-quick-card';
    for(const [tag,text] of [['h4',title],['strong',value],['small',caption]]){
      const line=document.createElement(tag);
      line.textContent=text;
      node.append(line);
    }
    return node;
  }
  function quickAction(card,label,activate){
    const button=document.createElement('button');
    button.type='button';
    button.textContent=label;
    button.setAttribute('aria-haspopup','dialog');
    button.onclick=activate;
    card.append(button);
  }
  function renderOperatingCards(month,week,day){
    const rows=(annual&&(month==='all'||month.startsWith('2026-'))?documented:data)
      .filter(row=>(month==='all'||row.d.startsWith(month))&&(week==='all'||row.w===week)&&(!day||row.d===day));
    const {triaged,companies}=operatingMetrics(rows,payments,true);
    const periods=month!=='all'?[month]:week==='all'?months:[...new Set(rows.map(row=>row.d.slice(0,7)))];
    const financeRows=(annual&&(month==='all'||month.startsWith('2026-'))?documented:data)
      .filter(row=>periods.includes(row.d.slice(0,7)));
    const finance=operatingMetrics(financeRows,payments,false,live);
    const {totalPaid,totalCost}=finance;
    const forecast=forecastExpenses(periods,payments,billingTitles);
    const expected=forecast.every(value=>value!=null)?sumRecorded(forecast):null;
    const ceiling=periods.every(period=>budgetByMonth.has(period))?sumRecorded(periods.map(period=>budgetByMonth.get(period))):null;
    const variance=ceiling!=null&&expected!=null?ceiling-expected:null;
    const period=month!=='all'?monthName(month):week==='all'?'Todos os meses':periods.map(monthName).join(' + ');
    if(week!=='all'&&activeCostSeries!==null) closeCostChart();
    if(activeCostSeries!==null) showCostChart(financeRows,activeCostSeries,period);
    const card=(title,value,details=[],series=null)=>{
      const node=document.createElement('div');
      node.className='waste-kpi';
      const label=document.createElement('span');
      label.textContent=title;
      const main=document.createElement('strong');
      main.textContent=value;
      if(series!==null){
        const chartLink=document.createElement('a');
        chartLink.href='#wa-costChart';
        const chartCaption=document.createElement('small');
        chartCaption.textContent='Ver no gráfico';
        chartCaption.style.display='block';
        chartLink.append(main,chartCaption);
        chartLink.setAttribute('aria-label',title+' · '+value+' · Ver gráfico');
        chartLink.onclick=event=>{
          event.preventDefault();
          if(week!=='all'){
            activeCostSeries=series;
            navigatePeriod(month,'all');
            el('costChart').focus();
            el('costChart').scrollIntoView({block:'start'});
          }else showCostChart(financeRows,series,period,true);
        };
        node.append(label,chartLink);
      }else node.append(label,main);
      for(const detail of details){
        const line=document.createElement('small');
        line.style.display='block';
        line.textContent=detail;
        node.append(line);
      }
      if(series!==null){
        const auditLink=document.createElement('a');
        auditLink.href='#wa-detail';
        auditLink.className='waste-audit-card-action';
        auditLink.textContent='Auditar custo';
        auditLink.setAttribute('aria-label','Auditar custo · '+costSeriesLabel(series));
        auditLink.onclick=event=>{
          event.preventDefault();
          openCostAudit(financeRows,series,period);
        };
        node.append(auditLink);
      }
      return node;
    };
    const scopedMtrs = live.filter(record => (month==='all'||record.date.startsWith(month)) &&
      (week==='all'||liveWeek(record.date)===week) && (!day||record.date===day));
    const mtrCost = sumRecorded(scopedMtrs.map(item=>item.cents));
    const unrated = scopedMtrs.filter(item=>item.cents===null).length;
    const closed=intervals.filter(interval=>(month==='all'||interval.date.startsWith(month))&&(week==='all'||interval.week===week));
    const audit=collectionDivergences(closed);
    const detailRows=day?audit.details.filter(row=>row.date===day):audit.details;
    const complete=detailRows.filter(row=>row.delta!=null);
    const outliers=complete.filter(row=>row.outside).length;
    const comparableDelta=sumRecorded(complete.map(row=>row.delta));
    const scope=el('cardPeriod').textContent;
    const collected=sumRecorded(detailRows.map(row=>row.collected));
    const weight=quickCard('Resíduos coletados',asKg(collected),
      'Indicom '+asKg(sumRecorded(detailRows.map(row=>row.weights[0])))+' · Bioreverse '+asKg(sumRecorded(detailRows.map(row=>row.weights[1]))));
    quickAction(weight,'Ver coletas e documentos',()=>openWeightAudit(detailRows,scope));
    const gaoComparable=sumRecorded(complete.map(row=>row.gaoWaste));
    const byCarriers=sumRecorded(complete.map(row=>row.collected));
    const difference=comparableDelta==null?'Sem base para comparar':comparableDelta===0?'Pesos iguais':
      asKg(Math.abs(comparableDelta))+(comparableDelta<0?' a menos nas coletoras':' a mais nas coletoras');
    const discrepancy=quickCard('Coletoras × lixo registrado pela GAO',difference,complete.length
      ?'GAO '+asKg(gaoComparable)+' · Coletoras '+asKg(byCarriers)
      :'Faltam registros suficientes de coleta ou de peso da GAO.');
    const coverage=document.createElement('small');
    coverage.textContent=(gaoComparable>0?'Diferença de '+rateFormat.format(Math.abs(comparableDelta)/gaoComparable)+' sobre o peso GAO. ':'')+
      complete.length+' de '+detailRows.length+' coletas comparáveis · '+outliers+' fora de ±5%.';
    discrepancy.append(coverage);
    quickAction(discrepancy,'Conferir diferenças',()=>openWeightAudit(detailRows,scope,true));
    const estimate=quickCard('Valor estimado pelos MTRs',paidText(mtrCost),
      scopedMtrs.length+' MTRs concluídos'+(unrated?' · '+unrated+' sem tarifa':''));
    quickAction(estimate,'Ver MTRs e tarifas',()=>openMtrAudit(scopedMtrs,scope));
    const financeCaption=week!=='all'||day?'Base mensal · '+period:
      finance.totalEstimated?'Inclui estimativa dos MTRs':'Base de baixas confirmadas';
    const cost=quickCard('Custo por kg de roupa triada',totalCost==null?'Custo indisponível':perKg(totalCost),costTargetText(totalCost));
    const basis=document.createElement('small');
    basis.textContent=totalCost==null?'Roupa triada na GAO (CRM) no recorte: '+asKg(triaged):
      paidText(finance.totalAmount)+' ÷ '+asKg(finance.totalCostWeight)+' de roupa triada na GAO (CRM)';
    cost.append(basis);
    if(totalCost!=null){
      const origin=document.createElement('small');
      origin.textContent=financeCaption;
      cost.append(origin);
    }
    const links=document.createElement('div');
    links.className='wa-quick-company';
    costCompanies.forEach(({label},index)=>quickAction(links,label+' · '+perKg(finance.companies[index].cost),()=>openCostAudit(financeRows,index,period)));
    cost.append(links);
    const graph=document.createElement('button');
    graph.type='button';
    graph.textContent='Ver gráfico da meta';
    graph.onclick=()=>showCostChart(financeRows,totalCostSeries,period,true);
    cost.append(graph);
    quickAction(cost,'Ver cálculo e documentos',()=>openCostAudit(financeRows,totalCostSeries,period));
    for(const node of [weight,discrepancy,estimate,cost]) node.lastElementChild.classList.add('wa-quick-primary');
    el('quickCards').replaceChildren(weight,discrepancy,estimate,cost);
    el('divergenceCards').replaceChildren(
      card('Divergência nos intervalos comparáveis',comparableDelta==null?'A conferir':signed(comparableDelta,kg)+' kg',
        [complete.length+' de '+detailRows.length+' intervalos com as duas bases']),
      card('Fora da tolerância de ±5%',String(outliers),['Apurado por coleta, antes de compensar diferenças']),
      card('A conferir',String(detailRows.length-complete.length),['Peso, comprovante ou início do intervalo a conferir'])
    );
    const divergenceColumns=['Indicom (kg)','Bioreverse (kg)','Coletoras (kg)','Lixo GAO (kg)','Desvio (kg)','Desvio (%)'];
    const figures=row=>[...row.weights.map(kg),kg(row.collected),kg(row.gaoWaste),signed(row.delta,kg),signed(row.rate,value=>rateFormat.format(value))];
    const finding=row=>row.pendingEvidence?'Comprovante a conferir':row.delta==null?'Peso GAO ou início a conferir':row.gaoWaste===0?'GAO zerado · conferir':row.outside?'Fora da tolerância':'Dentro da tolerância';
    const weeks=table(el('divergenceWeeks'),['Semana ISO','Intervalo coberto',...divergenceColumns,'Coletas fora da tolerância','Situação'],
      audit.weekly.map(row=>[showWeek(row.week),(row.first?date(row.first):'Início a conferir')+' até '+date(row.last),
        ...figures(row),row.outliers+' de '+row.count,row.pending?row.pending+' intervalo(s) a conferir':finding(row)]));
    audit.weekly.forEach((row,index)=>{if(row.outside||row.outliers) weeks.rows[index].cells[8].classList.add('waste-bad');});
    const details=table(el('divergenceDetails'),['Semana ISO','Início','Data da coleta',...divergenceColumns,'Situação','MTRs / comprovantes'],
      detailRows.map(row=>[showWeek(row.week),row.start?date(row.start):'—',date(row.date),...figures(row),finding(row),
        row.items.map(item=>item.carrier+' '+(item.protocol||'sem protocolo')+(item.status?' ('+item.status+')':'')).join(' · ')]));
    detailRows.forEach((row,index)=>{if(row.outside) details.rows[index].cells[9].classList.add('waste-bad');});
    const intervalSection=el('intervalCosts');
    intervalSection.hidden=month==='all'&&week==='all';
    if (!intervalSection.hidden) {
      const observed=data.filter(row=>(month==='all'||row.d.startsWith(month))&&(week==='all'||row.w===week));
      const rateText=value=>value==null?'—':rateFormat.format(value);
      const summary=weeklyCollectionIntervals(closed,observed);
      table(el('intervalTable'),['Semana ISO','Empresa / fonte','Roupa triada (kg)','Lixo (kg)','Lixo / triagem','Custo estimado','R$/kg de lixo','Centavos/kg de roupa triada','Cobertura'],
        summary.flatMap(row=>[
          [showWeek(row.week),'GAO · CRM',kg(row.gaotriaged),kg(row.gaowaste),rateText(row.gaorate),'—','—','—',row.gaodays+' dias registrados'],
          ...row.carriers.map(item=>[showWeek(row.week),item.carrier,kg(item.triaged),kg(item.waste),rateText(item.rate),paidText(item.cost),item.perWasteKg==null?'—':formatWasteCostBRL(item.perWasteKg),perKg(item.perTriagedKg),
            [item.pending?item.pending+' intervalo(s) a conferir':item.waste==null?'Sem coleta registrada':'Intervalos apurados',item.unrated?item.unrated+' MTR(s) sem tarifa':''].filter(Boolean).join(' · ')])
        ]));
      table(el('intervalDetails'),['Semana ISO','De','Até (coleta)','Coletora(s)','Roupa triada (kg)','Lixo (kg)','Custo estimado','Conferência'],
        closed.map(row=>[showWeek(row.week),row.start?date(row.start):'—',date(row.date),[...new Set(row.items.map(item=>item.carrier))].join(' + '),
          kg(row.triaged),kg(sumRecorded(row.items.map(item=>item.weight))),paidText(sumRecorded(row.items.map(item=>item.cents))),row.reason||'Intervalo apurado']));
    }
    const weeklySection=el('weeklyCosts');
    weeklySection.hidden=month==='all'&&week==='all';
    if(!weeklySection.hidden){
      const breakdown=weeklyMtrCosts(rows,scopedMtrs,liveWeek);
      table(el('weeklyCostsTable'), ['Semana ISO','Indicom','Bioreverse','Total estimado','Roupa triada (kg)','Custo estimado/kg'],
        breakdown.map(row=>[
          row.week.replace(/^(\d{4})-S(\d+)$/,'S$2/$1'),...row.byCompany.map(paidText),
          paidText(row.total)+(row.unrated?' · parcial':''),
          row.triaged==null?'Aguardando CRM':kg(row.triaged),
          row.perKg==null&&row.total!=null?(row.unrated?'Tarifa pendente':'Triagem pendente'):perKg(row.perKg)
        ]));
    }
    el('operatingCards').replaceChildren(
      card('Valor estimado pelos MTRs',paidText(mtrCost),[
        scopedMtrs.length+' MTRs concluídos · '+kg(scopedMtrs.reduce((sum,item)=>sum+Math.round(item.weight*100),0))+' kg',
        ...costCompanies.map(({key,label})=>label+': '+paidText(sumRecorded(scopedMtrs.filter(item=>item.carrier.toLowerCase()===key).map(item=>item.cents)))),
        ...(unrated ? [unrated+' MTR(s) sem tarifa informada'] : []),
        'Peso × tarifa por kg. Consulte a nota fiscal para o valor cobrado.'
      ]),
      card('Roupa triada · CRM GAO',triaged==null?'Aguardando CRM':kg(triaged)+' kg',
        triaged==null&&crmTriage?.cutoff?['Consulta disponível até '+date(crmTriage.cutoff)]:[]),
      ...companies.map(({rate},index)=>card(
        (index===0?'Indicom':'Bioreverse')+' · custo mensal por kg de roupa triada',perKg(finance.companies[index].cost),
        ['Percentual sobre a roupa triada: '+(rate==null?'—':rateFormat.format(rate)),
          'Valor pago na competência: '+paidText(finance.companies[index].paid),
          ...(finance.companies[index].estimated?['Custo calculado com estimativa dos MTRs']:[]),
          'Gasto previsto: '+paidText(forecast[index])],index
      )),
      card('Indicom + Bioreverse · custo por kg de roupa triada',perKg(totalCost),
        ['Total pago confirmado: '+paidText(totalPaid),
          ...(finance.totalEstimated?['Custo calculado com estimativa dos MTRs']:[])],totalCostSeries),
      card('Orçamento de resíduos',variance==null?(ceiling==null?'Orçamento pendente':'Previsão indisponível'):variance<0?'Acima do orçamento':'Dentro do orçamento',
        ['Competência: '+period,'Teto orçado: '+paidText(ceiling),'Gasto previsto: '+paidText(expected),
          ...(variance==null?[]:[(variance<0?'Excedente previsto: ':'Saldo previsto: ')+paidText(Math.abs(variance))])])
    );
    el('operatingNote').textContent=week!=='all'
      ?'Financeiro e custo por kg da competência completa · '+period+'. A triagem e os percentuais seguem o recorte do gráfico.'
      :'Financeiro por competência do mês anterior ao vencimento. O custo por kg usa o peso triado das competências selecionadas.';
    el('operatingNote').textContent+=' Em competências sem baixa, o custo por kg usa o valor estimado dos MTRs. A previsão usa títulos ou baixas da competência. Sem valor registrado, usa a média de até três competências anteriores com baixa.'+
      (payments?.snapshot?' Baixas conferidas em '+date(payments.snapshot)+'.':'');
  }

  function renderHospitalTriage(month,week,day){
    const source=attachmentNames.crm_triage_by_sector_v2;
    if(!source){el('hospitalPeriod').textContent='Triagem hospitalar ainda não importada neste ambiente.';return;}
    const selected=d=>(month==='all'||d.startsWith(month))&&(week==='all'||liveWeek(d)===week)&&(!day||d===day);
    const selectedMonths=[...new Set(source.days.filter(row=>selected(row.date)).map(row=>row.date.slice(0,7)))];
    const measure=value=>Number.isFinite(value)?nf.format(value):'Sem base';
    const lines=selectedMonths.map(key=>{
      const fullMonth=week==='all'&&!day&&source.to>=new Date(Date.UTC(Number(key.slice(0,4)),Number(key.slice(5,7)),0)).toISOString().slice(0,10);
      const financial=fullMonth?monthlyWasteTriageCost(key,annual?documented:data,live,payments,billingTitles):null;
      const stats=hospitalPeriodMetrics(source,events,d=>selected(d)&&d.startsWith(key),financial);
      return [date(stats.from)+' a '+date(stats.to),measure(stats.hospitalKg),measure(stats.collectedKg),
        stats.gramsPerHospitalKg==null?'Sem base':measure(stats.gramsPerHospitalKg)+' g/kg',
        stats.reaisPerHospitalKg==null?'Custo incompleto':formatWasteCostBRL(stats.reaisPerHospitalKg),
        stats.costSource+' · '+stats.collections+' coletas'+(stats.unclassifiedKg>0?' · '+measure(stats.unclassifiedKg)+' kg sem classificação de cliente':'')];
    });
    el('hospitalPeriod').textContent='Segue os filtros de mês, semana e dia acima. Base hospitalar importada de '+date(source.from)+' a '+date(source.to)+'.';
    table(el('hospitalSummary'),['Período','Hospitalar bruto (kg)','Coletoras total (kg)','Coletoras total / hospitalar','Custo total / hospitalar (R$/kg)','Cobertura e origem do custo'],lines);
    el('hospitalOrigin').textContent=source.source+'. '+source.date_basis+'. '+source.orders+' comandas únicas; total geral reconciliado com o cartão CRM: '+measure(source.dashboard_total_kg)+' kg. '+source.classification_note+' Os dados de coleta e a triagem geral anteriores foram preservados. Não somamos esta base à geral.';
  }
  function render(){
    renderIndcom();
    const week=el('week').value;
    const chartRows=inMonth().filter(r=>week==='all'||r.w===week);
    const selected=selectedDay?chartRows.filter(r=>r.d===selectedDay):chartRows;
    const totals=values(selected);
    const month = el('month').value;
    el('cardPeriod').textContent=selectedDay?date(selectedDay):week!=='all'
      ?week+(month==='all'?'':' · '+monthName(month)):month==='all'?'Todos os meses':monthName(month);
    renderOperatingCards(month,week,selectedDay);
    renderHospitalTriage(month,week,selectedDay);
    const bioPeriod = bioTitles.filter(([competence]) =>
      month === 'all' ? months.includes(competence) : competence === month
    );
    const bioCents = bioPeriod.reduce((total,[,,cents]) => total + cents,0);
    el('bioTitle').textContent='Títulos BIOREVERSE · '+(bioPeriod.length?kg(bioCents/1.70)+' kg estimados':'sem título no mês');
    updateChart(chartRows,month,week,selectedDay,mode);
    const bioEvidence=r=>{
      const link=evidence(bioArchiveByMonth[r.d.slice(0,7)],r.bio[0]);
      if(!r.bio_correction)return link;
      const cell=document.createElement('span');
      cell.append(document.createTextNode(r.bio_correction.source+' · '+r.bio_correction.reference+' · PDF original '+kg(r.bio_correction.original_centi_kg)+' kg ('),link,document.createTextNode(')'));
      return cell;
    };
    const pdfs=()=>selected.flatMap(r=>[
      ...r.pdf.map(([n,os,p,archive,status])=>[
        date(r.d),r.w,'INDCOM',status?[n,archive,status].filter(Boolean).join(' · '):evidence('indcom',n),os??'—',kg(p)
      ]),
      ...(newBio.get(r.d)?.map(([number,weight])=>[date(r.d),r.w,'BIOREVERSE',number+' · MTR concluído','—',kg(weight)]) ??
        (r.bio?[[date(r.d),r.w,'BIOREVERSE',bioEvidence(r),'—',kg(r.bio[1])]]:[]))
    ]);
    el('cards').replaceChildren(...[0,6,8,10,11].map(i=>{
      const card=document.createElement('button');
      card.className='waste-kpi'+([3,6].includes(i)?' waste-audit-emphasis':'');
      const title=document.createElement('span'), value=document.createElement('strong');
      title.textContent=columns[visibleMetrics.indexOf(i)];value.textContent=totals[i]===null?'Sem dados':kg(totals[i])+' kg';
      card.append(title,value);
      return detailCard(card,i,title.textContent,value.textContent,selected,pdfs);
    }));
    const weekly=mode==='weekly';
    el('title').textContent=(weekly?'Resumo por semana ISO':'Resumo mensal')+' · kg';
    const groups=group(selected,r=>weekly?r.w:r.d.slice(0,7));
    const lines=groups.map(([k,rs])=>[weekly?k:monthName(k),interval(rs),...visibleMetrics.map(i=>kg(values(rs)[i]))]);
    const linkedColumns=columns.map((label,column)=>{
      const index=visibleMetrics[column];
      if(index===8||(index===0&&crmTriage)) return label;
      if(index===10||index===11) {
        const link=document.createElement('a');
        link.href='#wa-refsTitle';
        link.textContent=label;
        return link;
      }
      return evidence('workbook',label);
    });
    const body=table(el('summary'),[weekly?'Semana ISO':'Mês','Datas no recorte',...linkedColumns],[...lines,['Total','',...visibleMetrics.map(i=>kg(totals[i]))]]);
    body.lastElementChild.className='total';
    table(el('daily'),['Data','Semana ISO',...linkedColumns.map(link=>typeof link==='string'?link:link.cloneNode(true))],selected.map(r=>[date(r.d),r.w,...visibleMetrics.map(i=>kg(values([r])[i]))]));
    el('dailyTitle').textContent='Conferência por data · '+selected.length+' dias';
    const manifests=pdfs();
    el('pdfTitle').textContent='Manifestos INDCOM e BIOREVERSE · '+manifests.length+' documentos';
    if(manifests.length) table(el('pdf'),['Data','Semana ISO','Empresa','Manifesto ou arquivo','OS','Peso (kg)'],manifests);
    else el('pdf').textContent='Nenhum manifesto no recorte.';
  }
  function navigatePeriod(month,week,day=null){
    el('month').value=month;
    refreshWeeks();
    el('week').value=week;
    selectedDay=day;
    setMode(week==='all'?'monthly':'weekly');
  }
  el('month').onchange=()=>navigatePeriod(el('month').value,'all');
  el('week').onchange=()=>navigatePeriod(el('month').value,el('week').value);
  function setMode(next){
    mode=next;
    for(const id of ['monthly','weekly'])el(id).setAttribute('aria-pressed',String(id===mode));
    render();
  }
  el('monthly').onclick=()=>navigatePeriod(el('month').value,'all');
  el('weekly').onclick=()=>setMode('weekly');
  renderAnnual();renderBioFinance();refreshWeeks();setMode('monthly');
}
