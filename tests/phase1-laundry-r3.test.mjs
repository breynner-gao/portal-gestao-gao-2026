import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read=name=>fs.readFileSync(new URL('../'+name,import.meta.url),'utf8');
function runtime(name,expose,fetch=async()=>{throw Error('Consulta inesperada')}){
 const ctx={console,Intl,Date,Map,Set,Promise,JSON,Object,String,Number,Array,Error,AbortController,AbortSignal,URL,URLSearchParams,
  localStorage:{},location:{pathname:'/teste'},setInterval(){},setTimeout(){return 1},clearTimeout(){},addEventListener(){},dispatchEvent(){},fetch,
  document:{readyState:'loading',createElement:()=>({}),head:{appendChild(){}},addEventListener(){},querySelector:()=>null},MutationObserver:class{observe(){}}};
 ctx.window=ctx;vm.createContext(ctx);
 vm.runInContext(read('laundry-delivery-time-v1.js'),ctx);
 const code=read(name).replace(/\}\)\(\);\s*$/,`globalThis.subject={${expose}};})();`);
 vm.runInContext(code,ctx);return ctx;
}

test('painel conta BOX e Ortopedia ainda pendentes, sem depender de conclusão',()=>{
 const {subject}=runtime('laundry-dashboard-v97.js','pendingTimingCount,deliveryWindowLabel,routeIsLate');
 const schedules=[{id:'box',timing_pending:true},{id:'ortopedia',timing_pending:true},{id:'regular',timing_pending:false}];
 const deliveries=[{id:'1',schedule_id:'box',status:'PENDENTE',timing_pending:true},{id:'2',schedule_id:'ortopedia',status:'PENDENTE',timing_pending:true},{id:'3',schedule_id:'regular',status:'CONCLUIDO',timing_pending:false}];
 assert.equal(subject.pendingTimingCount(deliveries,schedules),2);
 assert.equal(subject.pendingTimingCount(deliveries.filter(d=>d.schedule_id==='box'),schedules),1);
 assert.equal(subject.pendingTimingCount([],schedules),0);
});

test('atraso começa no fim real da janela e usa o identificador da programação',()=>{
 const {subject}=runtime('laundry-dashboard-v97.js','deliveryWindowLabel,routeIsLate');
 const plan={id:'manha',sector_id:'setor',date:'2026-12-23',scheduled_time:'08:00:00',window_end:'09:00:00'};
 assert.equal(subject.deliveryWindowLabel(plan),'08:00–09:00');
 assert.equal(subject.deliveryWindowLabel({...plan,timing_pending:true}),'Horário pendente');
 assert.equal(subject.deliveryWindowLabel({...plan,window_end:null}),'Horário pendente');
 assert.equal(subject.routeIsLate(plan,[],new Date('2026-12-23T11:30:00Z')),false);
 assert.equal(subject.routeIsLate(plan,[],new Date('2026-12-23T12:01:00Z')),true);
 assert.equal(subject.routeIsLate({...plan,timing_pending:true},[],new Date('2026-12-23T15:00:00Z')),false);
 assert.equal(subject.routeIsLate(plan,[{schedule_id:'noite',sector_id:'setor',service_date:plan.date}],new Date('2026-12-23T15:00:00Z')),true);
 assert.equal(subject.routeIsLate(plan,[{schedule_id:'manha',sector_id:'setor',service_date:plan.date}],new Date('2026-12-23T15:00:00Z')),false);
});

test('produção mantém nome curto no login do portal e e-mail no login direto',()=>{
 const {subject}=runtime('supabase-auth-v1.js','emailForLogin');
 assert.equal(subject.emailForLogin('homolog.admin'),null);
 assert.equal(subject.emailForLogin(' entregador '),null);
 assert.equal(subject.emailForLogin(' Pessoa@Empresa.com '),'pessoa@empresa.com');
 assert.equal(subject.emailForLogin('outro.usuario'),null);
 assert.match(read('supabase-auth-v1.js'),/const email=emailForLogin\(username\);[\s\S]*?request\('\/auth\/v1\/token\?grant_type=password',\{email,password\}\)/);
});

async function queueFixture(status){
 const calls=[],resolvers=[];
 const data={laundry_delivery_schedules:[{id:'s1',sector_id:'sector',scheduled_time:'08:00:00',window_end:'09:00:00'}],laundry_deliveries:[{id:'d1',schedule_id:'s1',sector_id:'sector',status}],laundry_delivery_schedule_items:[{schedule_id:'s1',product_id:'p1',quantity:5}],laundry_delivery_items:[{delivery_id:'d1',product_id:'p1',planned_quantity:5}],laundry_products:[{id:'p1',name:'Peça'}]};
 const ctx=runtime('laundry-delivery-v622.js','state,load',url=>{
  const table=new URL(url).pathname.split('/').at(-1);calls.push({table,url});
  return new Promise(resolve=>resolvers.push(()=>resolve({ok:true,text:async()=>JSON.stringify(data[table]||[])})));
 });
 ctx.subject.state.scope={clients:[{id:'client'}],units:[{id:'unit',client_id:'client'}],sectors:[{id:'sector',unit_id:'unit'}]};
 const task=ctx.subject.load();await new Promise(setImmediate);
 assert.deepEqual(calls.map(c=>c.table),['laundry_delivery_schedules','laundry_deliveries']);
 assert.doesNotMatch(calls[1].url,/select=\*|observation/);
 resolvers.splice(0).forEach(r=>r());await new Promise(setImmediate);
 if(status==='EM_ATENDIMENTO'){
  assert.deepEqual(calls.slice(2).map(c=>c.table),['laundry_delivery_schedule_items','laundry_delivery_items','laundry_products']);
  resolvers.splice(0).forEach(r=>r());
 }
 await task;return {ctx,calls};
}
test('fila fechada faz somente duas consultas paralelas, sem carregar produtos e itens',async()=>{
 const {ctx,calls}=await queueFixture('PENDENTE');assert.equal(calls.length,2);assert.equal(ctx.subject.state.schedules.length,1);assert.equal(ctx.subject.state.deliveries.length,1);
});
test('entrega em atendimento carrega os detalhes necessários em paralelo',async()=>{
 const {ctx,calls}=await queueFixture('EM_ATENDIMENTO');assert.equal(calls.length,5);assert.equal(ctx.subject.state.items.length,1);assert.equal(ctx.subject.state.products.length,1);
});

test('coletas preservam a fila e mostram pendência, mesmo com horários preenchidos',()=>{
 const {subject}=runtime('laundry-collection-v97.js','collectionWindowLabel');
 const scheduledRun={schedule_id:'programacao-existente'};
 assert.equal(subject.collectionWindowLabel({...scheduledRun,timing_pending:true},{scheduled_start:'17:00',scheduled_end:'18:00'}),'Horário pendente');
 assert.equal(subject.collectionWindowLabel(scheduledRun, {timing_pending:true,scheduled_start:'17:00',scheduled_end:'18:00'}),'Horário pendente');
 assert.equal(subject.collectionWindowLabel(scheduledRun, {scheduled_start:'13:00',scheduled_end:'14:00'}),'Janela 13:00–14:00');
 assert.equal(subject.collectionWindowLabel(scheduledRun, {scheduled_start:'13:00'}),'Horário pendente');
 assert.equal(subject.collectionWindowLabel({schedule_id:null},undefined),'Coleta extra · sem janela');
});
