import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=n=>fs.readFileSync(new URL('../'+n,import.meta.url),'utf8');
function runtime(name,expose){
 const ctx={console,Intl,Date,Map,Set,Promise,JSON,Object,String,Number,Array,Error,AbortSignal,URL,URLSearchParams,
  localStorage:{},location:{pathname:'/teste'},setInterval(){},setTimeout(){return 1},clearTimeout(){},addEventListener(){},
  document:{createElement:()=>({}),head:{appendChild(){}},addEventListener(){},querySelector:()=>null}};
 ctx.window=ctx;vm.createContext(ctx);vm.runInContext(read('laundry-delivery-time-v1.js'),ctx);
 vm.runInContext(read(name).replace(/\}\)\(\);\s*$/,`globalThis.subject={${expose}};})();`),ctx);return ctx.subject;
}
test('late pending route remains actionable; end of window is not a terminal state',()=>{
 const x=runtime('laundry-delivery-v622.js','state,statusDone,routeLate,deliveryCard');x.state.date='2026-12-23';
 const s={id:'s',sector_id:'sec',scheduled_time:'15:00:00',window_end:'15:30:00'},d={id:'d',schedule_id:'s',status:'PENDENTE'};x.state.deliveries=[d];
 assert.equal(x.routeLate(s,d,new Date('2026-12-23T18:30:00Z')),false);
 assert.equal(x.routeLate(s,d,new Date('2026-12-23T18:30:01Z')),true);
 assert.equal(x.statusDone(d),false);
 const html=x.deliveryCard(s,new Map([['sec',{name:'SDI'}]]),new Map());
 assert.match(html,/Iniciar entrega/);assert.match(html,/Não entregue/);
 assert.equal(x.routeLate({...s,timing_pending:true},d,new Date('2026-12-23T23:00:00Z')),false);
});
test('closed routes are distinct in history and cannot start through normal queue',()=>{
 const x=runtime('laundry-delivery-v622.js','statusDone,closureLabel');
 for(const status of ['NAO_ENTREGUE','NAO_HOUVE_ENTREGA','NAO_REALIZADA','CONCLUIDO'])assert.equal(x.statusDone({status}),true);
 assert.equal(x.closureLabel({status:'NAO_REALIZADA'}),'Não realizada');assert.equal(x.closureLabel({status:'NAO_ENTREGUE'}),'Não entregue');
});
test('negative closure is not counted as a performed delivery',()=>{
 const x=runtime('laundry-dashboard-v97.js','done,routeIsLate');
 for(const status of ['NAO_ENTREGUE','NAO_REALIZADA','NAO_HOUVE_ENTREGA'])assert.equal(x.done(status),false);
 assert.equal(x.done('CONCLUIDO'),true);
 const p={id:'s',date:'2026-12-23',sector_id:'sec',scheduled_time:'08:00',window_end:'09:00'};
 assert.equal(x.routeIsLate(p,[{schedule_id:'s',service_date:p.date,status:'NAO_REALIZADA'}],new Date('2026-12-23T18:00:00Z')),false);
});
