// Weights here are kg; collectionEvents stores hundredths of kg and costs in cents.
export function hospitalPeriodMetrics(source,events,inPeriod,cost=null){
  const days=(source?.days??[]).filter(row=>inPeriod(row.date));
  const collections=events.filter(row=>inPeriod(row.date)&&(!source?.from||row.date>=source.from)&&(!source?.to||row.date<=source.to));
  const sum=key=>days.length?days.reduce((total,row)=>total+row[key],0):null;
  const hospitalKg=sum('hospital');
  const missingWeights=collections.filter(row=>!Number.isFinite(row.weight)).length;
  const collectedKg=collections.length&&!missingWeights?collections.reduce((total,row)=>total+row.weight,0)/100:null;
  const missingCosts=collections.filter(row=>!Number.isFinite(row.cents)).length;
  const estimatedCents=collections.length&&!missingCosts?collections.reduce((total,row)=>total+row.cents,0):null;
  const cents=cost?cost.missing.length||cost.dayLimit?null:cost.total:estimatedCents;
  return {hospitalKg,hotelKg:sum('hotel'),internalKg:sum('internal'),unclassifiedKg:sum('unclassified'),
    from:days[0]?.date,to:days.at(-1)?.date,days:days.length,orders:days.reduce((s,d)=>s+d.orders,0),
    collections:collections.length,collectedKg,missingWeights,missingCosts,costReais:cents==null?null:cents/100,
    gramsPerHospitalKg:collectedKg!=null&&hospitalKg>0?1000*collectedKg/hospitalKg:null,
    reaisPerHospitalKg:cents!=null&&hospitalKg>0?cents/100/hospitalKg:null,
    costSource:cost?'Competência financeira; pode conter estimativa':'Estimativa dos MTRs',
    hospitalExclusiveValidated:false};
}
