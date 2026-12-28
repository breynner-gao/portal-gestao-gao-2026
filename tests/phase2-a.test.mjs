import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=n=>fs.readFileSync(new URL('../'+n,import.meta.url),'utf8');
function runtime(file,names,extra={}){
 const ctx={console,Intl,Date,Map,Set,Promise,JSON,Object,String,Number,Array,Error,AbortSignal,URL,URLSearchParams,localStorage:{},location:{pathname:'/teste'},setInterval(){},setTimeout(){return 1},clearTimeout(){},addEventListener(){},document:{createElement:()=>({}),head:{appendChild(){}},addEventListener(){},querySelector:()=>null},...extra};
 ctx.window=ctx;vm.createContext(ctx);vm.runInContext(read('laundry-delivery-time-v1.js'),ctx);
 vm.runInContext(read(file).replace(/\}\)\(\);\s*$/,'globalThis.subject={'+names+'};})();'),ctx);return {subject:ctx.subject,ctx};
}
test('collection review and non-performed closure are not a normal weighing action',()=>{
 const {subject:x}=runtime('laundry-collection-v97.js','state,collectionCardState,collectionCard');
 x.state.bags=[];x.state.schedules=[];
 for(const [status,tone] of [['PENDENTE_REVISAO','amber'],['NAO_REALIZADA','gray']]){
  const row={id:'r',sector_id:'s',client_id:'c',schedule_id:'planned',status,service_date:'2026-12-24'};
  const result=x.collectionCardState(row);assert.equal(result.blocked,true);assert.equal(result.done,false);assert.equal(result.tone,tone);
  const html=x.collectionCard(row,new Map([['s',{name:'<Setor>'}]]),[{id:'c',name:'Cliente'}]);assert.match(html,/Consultar situação/);assert.doesNotMatch(html,/Abrir lançamento|Continuar lançamento/);assert.match(html,/&lt;Setor&gt;/);
 }
});
test('opening a route in review goes only to supervisor consultation, without creating or starting a run',async()=>{
 let opened=0,writes=0;
 const {subject:x,ctx}=runtime('laundry-collection-v97.js','state,openRun',{fetch:async()=>{writes++;throw Error('Write forbidden in review')}});
 ctx.GAOLaundryReviews={open:async()=>opened++};x.state.scope={sectors:[]};x.state.runs=[{id:'r',status:'PENDENTE_REVISAO'}];
 await x.openRun('r');assert.equal(opened,1);assert.equal(writes,0);
});
test('consulting historical collection schedules never inserts pending runs',async()=>{
 const requests=[];const {subject:x}=runtime('laundry-collection-v97.js','syncRuns',{fetch:async(url,opts)=>{requests.push({url,method:opts.method||'GET'});return {ok:true,text:async()=>JSON.stringify([{id:'s',active:true}])}}});
 const result=await x.syncRuns({clientId:'c',date:'2026-12-24',shift:'MANHA'},()=>true);
 assert.equal(result.length,1);assert.equal(requests.length,1);assert.equal(requests[0].method,'GET');assert.match(requests[0].url,/laundry_collection_schedules_v2/);
});
test('dashboard separates collection review/closure from open overdue collections',()=>{
 const {subject:x}=runtime('laundry-dashboard-v97.js','collectionRouteOpen');
 const p={id:'s',date:'2026-12-24'};
 for(const status of ['PENDENTE_REVISAO','NAO_REALIZADA','CONCLUIDA','CANCELADA'])assert.equal(x.collectionRouteOpen(p,[{schedule_id:'s',service_date:p.date,status}]),false);
 for(const status of ['PENDENTE','EM_COLETA'])assert.equal(x.collectionRouteOpen(p,[{schedule_id:'s',service_date:p.date,status}]),true);
 assert.equal(x.collectionRouteOpen(p,[{schedule_id:'other',service_date:p.date,status:'CONCLUIDA'}]),true);
});
test('delivery review is distinct from completion and ordinary lateness',()=>{
 const {subject:x}=runtime('laundry-delivery-v622.js','state,statusDone,routeLate,reviewSummary');
 x.state.date='2026-12-24';const d={id:'r',schedule_id:'s',sector_id:'sec',status:'PENDENTE_REVISAO'};x.state.deliveries=[d];
 assert.equal(x.statusDone(d),false);assert.equal(x.routeLate({scheduled_time:'08:00',window_end:'09:00'},d,new Date('2026-12-25T00:00:00Z')),false);
 const html=x.reviewSummary(new Map([['sec',{name:'SDI <teste>'}]]));assert.match(html,/revisão/);assert.match(html,/SDI &lt;teste&gt;/);assert.doesNotMatch(html,/Iniciar entrega|Finalizar entrega/);
});
test('supervisor module is authentication-gated and requests decisions with optimistic concurrency',()=>{
 const index=read('index.html');assert.match(index,/type="application\/gao-auth"[^>]*data-gao-src="\/laundry-route-review-v1.js/);
 const source=read('laundry-route-review-v1.js');assert.match(source,/GAO_AUTH_READY/);assert.match(source,/p_expected_requested_at:r.requested_at/);assert.match(source,/if\(submit.disabled\)return/);assert.match(source,/form.elements.note.value.trim/);
});
