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

export function collectionEvents(archive, live, estimate) {
  const archived = [
    ...(archive?.indicom ?? []).map(([date,week,protocol,,weight])=>({date,protocol,weight,carrier:'INDCOM'})),
    ...(archive?.bioreverse ?? []).map(([date,week,protocol,weight])=>({date,protocol,weight,carrier:'BIOREVERSE'}))
  ].filter(item=>item.date && item.weight>0);
  const events = live.filter(item=>companies.includes(item.carrier)&&item.weight>0)
    .map(item=>({...item,weight:Math.round(item.weight*100)}));
  const claimed = new Set();
  for (const item of archived) {
    const match = events.findIndex((event,index)=>!claimed.has(index) && event.carrier===item.carrier &&
      (String(event.protocol)===String(item.protocol) || (event.date===item.date && event.weight===item.weight)));
    if (match>=0) {
      claimed.add(match);
    } else {
      const cents = estimate({company:item.carrier,date:item.date,manifestKg:item.weight/100}).cents;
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
  const daily = new Map(dailyRows.map(row=>[row.d,row.crm_triage?.[1] ?? null]));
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
        if (daily.get(day)==null) {
          triaged = null;
          reason = 'Triagem incompleta no intervalo';
          break;
        }
        triaged += daily.get(day);
      }
    }
    return {start,date,week:weekFor(date),items,triaged,reason};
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
