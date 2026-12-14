export const kgRate=(numerator,denominator,multiplier=100)=>
 Number.isFinite(numerator)&&numerator>=0&&Number.isFinite(denominator)&&denominator>0?multiplier*numerator/denominator:null;

export function rankOccurrences(rows,key){
 const totals=new Map();
 for(const row of rows){
  if(row.auditOnly||!Array.isArray(row.items))continue;
  for(const item of row.items){
   if(!Number.isFinite(item.weight)||item.weight<=0)continue;
   const label=(key==='client'?row.client:item[key])||'Sem classificação';
   totals.set(label,(totals.get(label)||0)+item.weight);
  }
 }
 return [...totals].sort((a,b)=>b[1]-a[1]);
}

export function groupAuditRows(rows,key){
 const groups=new Map();
 for(const row of rows){
  if(row.auditOnly)continue;
  const id=key(row.date);
  if(!groups.has(id))groups.set(id,[]);
  groups.get(id).push(row);
 }
 return [...groups].sort(([a],[b])=>a.localeCompare(b));
}
