const index=(rows=[])=>new Map(rows.map(r=>[r.id,r]));
export const dayNames=['Domingo','Segunda-feira','Terça-feira','Quarta-feira','Quinta-feira','Sexta-feira','Sábado'];
export const shifts={MANHA:'Manhã',TARDE:'Tarde',NOITE:'Noite'};
export const clock=value=>String(value||'').slice(0,5);
export const clean=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export function connectWindows({windows=[],clients=[],units=[],sectors=[],delivery=[],collection=[]}){
 const cs=index(clients),us=index(units),ss=index(sectors),ds=index(delivery),co=index(collection);
 return windows.flatMap(row=>{
  const schedule=(row.kind==='entrega'?ds:co).get(row.id),sector=ss.get(schedule?.sector_id),unit=us.get(sector?.unit_id),client=cs.get(unit?.client_id);
  // Relacionar por IDs; nunca pelo nome de um setor ou cliente.
  if(!schedule||!sector||!unit||!client||schedule.client_id&&schedule.client_id!==client.id)return [];
  return [{...row,sector_id:sector.id,unit_id:unit.id,client_id:client.id,sector:sector.name,unit:unit.name,client:client.name,client_code:client.code}];
 });
}
export function filterWindows(rows,{client='',search='',day='',kind='',pending=false,inactive=false}={}){
 if(!client)return [];
 return rows.filter(r=>r.client_id===client&&(inactive||r.active)&&(!pending||r.timing_pending)&&(day===''||Number(r.weekday)===Number(day))&&(!kind||r.kind===kind)&&(!search||clean(r.sector+' '+r.unit).includes(clean(search))));
}
export function groupSectors(rows){
 const groups=new Map();for(const r of rows){if(!groups.has(r.sector_id))groups.set(r.sector_id,{id:r.sector_id,name:r.sector,unit:r.unit,rows:[]});groups.get(r.sector_id).rows.push(r);}
 return [...groups.values()].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')||a.unit.localeCompare(b.unit,'pt-BR'));
}
export function scheduledItems(scheduleId,items=[],products=[]){
 const ps=index(products),seen=new Set();return items.filter(i=>i.schedule_id===scheduleId).filter(i=>{if(i.id&&seen.has(i.id))return false;if(i.id)seen.add(i.id);return true;}).map(i=>({...i,name:ps.get(i.product_id)?.name||'Peça sem identificação no cadastro'}));
}
export function sortWindows(rows){return [...rows].sort((a,b)=>(Number(a.weekday)||7)-(Number(b.weekday)||7)||['MANHA','TARDE','NOITE'].indexOf(a.shift)-['MANHA','TARDE','NOITE'].indexOf(b.shift)||clock(a.start_time).localeCompare(clock(b.start_time))||a.kind.localeCompare(b.kind));}
export function validWindow(start,end,shift){const band={MANHA:['03:00','12:00'],TARDE:['12:01','17:00'],NOITE:['17:01','22:00']}[shift];return !!(start&&end&&end>start&&band&&start>=band[0]&&end<=band[1]);}
export function sameSlotCount(row,rows){return rows.filter(r=>r.active&&r.sector_id===row.sector_id&&r.client_id===row.client_id&&r.kind===row.kind&&Number(r.weekday)===Number(row.weekday)&&r.shift===row.shift).length;}
