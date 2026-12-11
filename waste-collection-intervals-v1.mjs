const companies = ['INDCOM','BIOREVERSE'];
const sumKnown = values => {
  const present = values.filter(value=>value!=null);
  return present.length ? present.reduce((sum,value)=>sum+value,0) : null;
};
const dayAfter = day => {
  const date = new Date(day+'T12:00:00Z');
  date.setUTCDate(date.getUTCDate()+1);
  return date.toISOString().slice(0,10);
};

const missingEvidence = new Set(['Pendente de documento por coleta','PDF indisponível','Possível duplicidade operacional']);

export function collectionWasteCost(items) {
  const incomplete = items.filter(item=>!(
    Number.isFinite(item.weight) && item.weight>0 &&
    Number.isFinite(item.cents) && item.cents>=0 && !missingEvidence.has(item.status)
  )).length;
  const waste = sumKnown(items.map(item=>item.weight));
  const cost = sumKnown(items.map(item=>item.cents));
  return {waste,cost,incomplete,perKg:items.length&&!incomplete?cost/waste:null};
}

export function collectionEvents(archive, live, estimate) {
  const archived = [
    ...(archive?.indicom ?? []).map(([date,week,protocol,,weight,status])=>({date,protocol,weight,status,carrier:'INDCOM'})),
    ...(archive?.bioreverse ?? []).map(([date,week,protocol,weight,status])=>({date,protocol,weight,status,carrier:'BIOREVERSE'}))
  ].filter(item=>item.date && item.status!=='Somente GAO na planilha' && (item.weight>0||missingEvidence.has(item.status)));
  const events = live.filter(item=>companies.includes(item.carrier)&&item.weight>0)
    .map(item=>({...item,weight:Math.round(item.weight*100)}));
  const claimed = new Set();
  for (const item of archived) {
    const match = events.findIndex((event,index)=>!claimed.has(index) && event.carrier===item.carrier &&
      (String(event.protocol)===String(item.protocol) || (event.date===item.date && event.weight===item.weight)));
    if (match>=0) {
      claimed.add(match);
    } else {
      const cents = item.weight==null ? null : estimate({company:item.carrier,date:item.date,manifestKg:item.weight/100}).cents;
      events.push({...item,cents});
      claimed.add(events.length-1);
    }
  }
  return events;
}

export function collectionIntervals(events, dailyRows, weekFor) {
  const dates = new Map();
  for (const event of events) {
    if (!dates.has(event.date)) dates.set(event.date,[]);
    dates.get(event.date).push(event);
  }
  const daily = new Map(dailyRows.map(row=>[row.d,row.crm_triage ?? []]));
  let previous = null;
  return [...dates].sort(([a],[b])=>a.localeCompare(b)).map(([date,items])=>{
    const start = previous ? dayAfter(previous) : null;
    previous = date;
    const carriers = [...new Set(items.map(item=>item.carrier))];
    let triaged = null;
    let reason = start ? '' : 'Sem coleta anterior registrada';
    if (start && carriers.length>1) reason = 'Duas coletoras no mesmo dia · divisão pendente';
    if (!reason) {
      triaged = 0;
      for (let day=start;day<=date;day=dayAfter(day)) {
        if (daily.get(day)?.[1]==null) {
          triaged = null;
          reason = 'Triagem incompleta no intervalo';
          break;
        }
        triaged += daily.get(day)[1];
      }
    }
    let gaoWaste = start ? 0 : null;
    for (let day=start;day&&day<=date;day=dayAfter(day)) {
      const recorded = daily.get(day)?.[0];
      if (recorded==null) {
        gaoWaste=null;
        break;
      }
      gaoWaste+=recorded;
    }
    return {start,date,week:weekFor(date),items,triaged,reason,gaoWaste};
  });
}

export function weeklyCollectionIntervals(intervals,dailyRows) {
  const weeks = new Set([...dailyRows.map(row=>row.w),...intervals.map(row=>row.week)].filter(Boolean));
  return [...weeks].sort().map(week=>{
    const days = dailyRows.filter(row=>row.w===week);
    const weekly = intervals.filter(row=>row.week===week);
    const gaotriaged = sumKnown(days.map(row=>row.crm_triage?.[1]));
    const gaowaste = sumKnown(days.map(row=>row.crm_triage?.[0]));
    const carriers = companies.map(carrier=>{
      const intervals = weekly.filter(row=>row.items.some(item=>item.carrier===carrier));
      const items = intervals.flatMap(row=>row.items.filter(item=>item.carrier===carrier));
      const waste = sumKnown(items.map(item=>item.weight));
      const cost = sumKnown(items.map(item=>item.cents));
      const priced = items.every(item=>item.cents!=null);
      const triaged = intervals.length&&intervals.every(row=>row.triaged!=null)
        ? intervals.reduce((sum,row)=>sum+row.triaged,0) : null;
      return {carrier,waste,cost,triaged,unrated:items.filter(item=>item.cents==null).length,
        perWasteKg:priced&&cost!=null&&waste>0?cost/waste:null,
        perTriagedKg:priced&&cost!=null&&triaged>0?cost/triaged:null,
        rate:waste!=null&&triaged>0?waste/triaged:null,
        pending:intervals.filter(row=>row.triaged==null).length};
    });
    return {week,gaotriaged,gaowaste,gaorate:gaotriaged>0&&gaowaste!=null&&days.every(row=>(row.crm_triage?.[0]!=null)===(row.crm_triage?.[1]!=null))?gaowaste/gaotriaged:null,
      gaodays:days.filter(row=>row.crm_triage?.[1]!=null).length,carriers};
  });
}

function difference(collected, gao) {
  const delta = collected!=null && gao!=null ? collected-gao : null;
  const rate = delta!=null && gao>0 ? delta/gao : null;
  const outside = delta!=null && Math.abs(delta)*100 > gao*5;
  return {delta,rate,outside};
}

export function collectionDivergences(intervals) {
  const details = intervals.map(row=>{
    const weights = companies.map(carrier=>sumKnown(row.items.filter(item=>item.carrier===carrier).map(item=>item.weight)));
    const collected = sumKnown(weights);
    const pendingEvidence = row.items.some(item=>missingEvidence.has(item.status)||item.weight==null);
    return {...row,weights,collected,pendingEvidence,...difference(pendingEvidence?null:collected,row.gaoWaste)};
  });
  const weeks = new Map();
  for (const row of details) {
    if (!weeks.has(row.week)) weeks.set(row.week,[]);
    weeks.get(row.week).push(row);
  }
  const weekly = [...weeks.entries()].sort(([a],[b])=>String(a).localeCompare(String(b))).map(([week,rows])=>{
    const weights = companies.map((_,index)=>sumKnown(rows.map(row=>row.weights[index])));
    const collected = sumKnown(rows.map(row=>row.collected));
    const pending = rows.filter(row=>row.delta==null).length;
    const gaoWaste = pending ? null : sumKnown(rows.map(row=>row.gaoWaste));
    return {week,weights,collected,gaoWaste,pending,first:rows[0].start,last:rows.at(-1).date,
      count:rows.length,outliers:rows.filter(row=>row.outside).length,...difference(collected,gaoWaste)};
  });
  return {details,weekly};
}
