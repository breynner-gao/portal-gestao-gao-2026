import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {runInNewContext} from 'node:vm';
import {isClientReport} from '../linen-client-dimension-v1.mjs';
import {normalizeImportedLinenRows} from '../linen-number-v1.mjs';
import {summarizeRows,applyFactionToRows,buildFactionMap} from '../linen-risk-rules-v150.mjs';
const source=await readFile(new URL('../linen-risk-panel-v150.js',import.meta.url),'utf8');
const sync=source.slice(source.indexOf('async function syncSharedSnapshot('),source.indexOf('async function fetchOnlineFaction()'));
const apply=source.slice(source.indexOf('function applyUploadedRows('),source.indexOf('function readRfidFile('));
function setup(failure=false,send=null){let body,calls=0;const context={state:{factionMap:{},baseRows:[],cloudBusy:false},rfidRevision:0,window:{confirm(){throw Error('não deve pedir confirmação adicional');}},isClientReport,normalizeImportedLinenRows,summarizeRows,applyFactionToRows,buildFactionMap,rowsWithIdeal:r=>r,br:String,todayLocal:()=> '2026-11-23',saveHistory:()=>{},saveCurrent:()=>{},render:()=>{},fetchOnlineFaction:()=>{},cloudContext:async()=>({canWrite:true,organizationId:'gao',userId:'u',token:'fake'}),fetch:async(url,options)=>{body=JSON.parse(options.body);calls++;if(send)return send(body,calls);return {ok:!failure,json:async()=>failure?{message:'sem acesso'}:[{updated_at:'2026-11-23T10:00:00Z'}]};},SUPABASE_URL:'https://example.test',SUPABASE_KEY:'test',LINEN_SNAPSHOT_TABLE:'snapshots'};const api=runInNewContext(sync+apply+';({applyUploadedRows})',context);return {context,api,getBody:()=>body,getCalls:()=>calls};}
const row={produto_id:42,produto_nome:'FRONHA',media_diaria:1,estoque_ideal:100,estoque_cliente:250};
test('selecionar a planilha publica arquivo e saldos automaticamente no portal',async()=>{const {context,api,getBody,getCalls}=setup();api.applyUploadedRows([row],'nova.xlsx');await new Promise(resolve=>setImmediate(resolve));assert.equal(getCalls(),1);assert.equal(getBody().file_name,'nova.xlsx');assert.equal(getBody().rows[0].estoqueIdeal,100);assert.equal(getBody().rows[0].estoqueUtil,250);assert.equal(context.state.needsCloudSync,false);assert.match(context.state.cloudStatus,/Nova planilha salva/);});
test('falha de publicação fica explícita e mantém a nova base pendente para tentar novamente',async()=>{const {context,api}=setup(true);api.applyUploadedRows([row],'nova.xlsx');await new Promise(resolve=>setImmediate(resolve));assert.equal(context.state.needsCloudSync,true);assert.equal(context.state.fileName,'nova.xlsx');assert.equal(context.state.cloudBusy,false);assert.match(context.state.cloudStatus,/NÃO foi salva.*sem acesso/);});

test('a planilha mais recente é enviada quando o upload anterior termina com falha',async()=>{
  let resolveFirst;
  const firstUpload=new Promise(resolve=>{resolveFirst=resolve;});
  const requests=[];
  const {context,api}=setup(false,async(body,count)=>{
    requests.push(body.file_name);
    if(count===1)return firstUpload;
    return {ok:true,json:async()=>[{updated_at:'2026-11-23T10:00:00Z'}]};
  });
  api.applyUploadedRows([row],'primeira.xlsx');
  await new Promise(resolve=>setImmediate(resolve));
  api.applyUploadedRows([{...row,estoque_cliente:305}],'segunda.xlsx');
  resolveFirst({ok:false,json:async()=>({message:'resposta indisponível'})});
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(requests,['primeira.xlsx','segunda.xlsx']);
  assert.equal(context.state.baseRows[0].estoqueUtil,305);
  assert.equal(context.state.needsCloudSync,false);
  assert.match(context.state.cloudStatus,/segunda.xlsx/);
});
