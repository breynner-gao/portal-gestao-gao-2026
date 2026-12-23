import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=n=>fs.readFileSync(new URL('../'+n,import.meta.url),'utf8');
function runtime(name,expose,extra={}){
 const ctx={console,Intl,Date,Map,Set,Promise,JSON,Object,String,Number,Array,Error,AbortSignal,URL,URLSearchParams,
  localStorage:{},location:{pathname:'/teste'},setInterval(){},setTimeout(){return 1},clearTimeout(){},addEventListener(){},
  document:{createElement:()=>({}),head:{appendChild(){}},addEventListener(){},querySelector:()=>null},...extra};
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

test('SDI afternoon completion uses schedule id, never the first same-sector morning row',()=>{
 const x=runtime('laundry-dashboard-v97.js','deliveryScheduledShift');
 const plan=[{id:'morning',sector_id:'sdi',date:'2026-12-23',shift:'MANHA'},{id:'afternoon',sector_id:'sdi',date:'2026-12-23',shift:'TARDE'}];
 const delivery={schedule_id:'afternoon',sector_id:'sdi',service_date:'2026-12-23',completed_at:'2026-12-23T19:23:41Z'};
 assert.equal(x.deliveryScheduledShift(delivery,plan),'TARDE');
 assert.equal(x.deliveryScheduledShift({...delivery,schedule_id:'missing'},plan),null);
 assert.equal(x.deliveryScheduledShift({...delivery,service_date:'2026-12-24'},plan),null);
 const counts=['MANHA','TARDE','NOITE'].map(shift=>[delivery].filter(d=>x.deliveryScheduledShift(d,plan)===shift).length);
 assert.deepEqual(counts,[0,1,0]);
});

test('signature requires visible ink, not only a touched canvas flag',()=>{
 const x=runtime('laundry-delivery-v622.js','hasSignatureInk,signatureData');
 assert.equal(x.hasSignatureInk(new Uint8ClampedArray([255,255,255,255,255,255,255,255])),false);
 assert.equal(x.hasSignatureInk(new Uint8ClampedArray([0,0,0,0,0,0,0,0])),false);
 assert.equal(x.hasSignatureInk(new Uint8ClampedArray([8,45,82,255,8,45,82,255])),true);
 const canvas={dataset:{signed:'1'},width:2,height:1,getContext:()=>({getImageData:()=>({data:new Uint8ClampedArray([255,255,255,255,255,255,255,255])})}),toDataURL:()=>{throw Error('Blank canvas must not be encoded')}};
 assert.equal(x.signatureData({querySelector:()=>canvas}),'');
});

async function finishFixture(signed){
 const calls=[],alerts=[],png='data:image/png;base64,fixture';
 const x=runtime('laundry-delivery-v622.js','state,finish',{
  alert:message=>alerts.push(message),fetch:async(url,opts)=>{calls.push({url,body:JSON.parse(opts.body)});return{ok:true,text:async()=>JSON.stringify([{id:'d',status:'CONCLUIDO'}])}}
 });
 const canvas={dataset:{signed:'1'},width:2,height:1,getContext:()=>({getImageData:()=>({data:new Uint8ClampedArray(signed?[8,45,82,255,8,45,82,255]:[255,255,255,255,255,255,255,255])})}),toDataURL:()=>png};
 const nodes={'.v622-kind':{value:'COMPLETA'},'.v622-time':{value:'16:23:41'},'.v622-date':{value:'2026-12-23'},'.v622-receiver':{value:'Recebedor de teste'},'.v622-signature':canvas};
 const card={querySelector:s=>nodes[s],querySelectorAll:s=>s==='.v622-qtd'?[{value:'5',dataset:{product:'p',planned:'5'}}]:[{value:'0',dataset:{product:'p'}}]};
 const button={closest:()=>card};Object.assign(x.state,{scope:{clients:[],units:[],sectors:[]},deliveries:[{id:'d',started_at:'2026-12-23T19:00:00Z',status:'EM_ATENDIMENTO'}],items:[{id:'i',delivery_id:'d',product_id:'p'}]});
 await x.finish('d',button);return{calls,alerts,png};
}
test('completion persists PNG in signature_data and does not embed it in observations',async()=>{
 const {calls,alerts,png}=await finishFixture(true);assert.equal(alerts.length,0);
 const payload=calls.find(c=>c.url.includes('laundry_deliveries?')).body;
 assert.equal(payload.signature_data,png);assert.doesNotMatch(payload.observation,/data:image/);assert.match(payload.observation,/GAO_ATENDIMENTO/);
});
test('empty signature blocks completion before any quantities or delivery are saved',async()=>{
 const {calls,alerts}=await finishFixture(false);assert.equal(calls.length,0);assert.match(alerts[0],/assinatura/);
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
