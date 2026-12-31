import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import vm from 'node:vm';import path from 'node:path';import {pathToFileURL,fileURLToPath} from 'node:url';
const deps=process.env.CAMPO_TEST_MODULES;if(!deps)throw Error('Defina CAMPO_TEST_MODULES com happy-dom@21.0.4 e fake-indexeddb@6.2.9');
const {Window}=await import(pathToFileURL(path.join(deps,'happy-dom/lib/index.js')));const {IDBFactory}=await import(pathToFileURL(path.join(deps,'fake-indexeddb/build/esm/index.js')));import {webcrypto} from 'node:crypto';
const app=fileURLToPath(new URL('../app/',import.meta.url));
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';
const day=()=>new Date().toLocaleDateString('en-CA',{timeZone:'America/Sao_Paulo'});
async function until(check){for(let i=0;i<200;i++){if(await check())return;await new Promise(r=>setTimeout(r,10));}throw Error('Condição não atingida');}
async function setup({kind='delivery',idb=new IDBFactory(),saved,server,online=true}={}){
 const w=new Window({url:'https://campo-test.invalid/app/'});w.confirm=()=>true;w.document.body.innerHTML='<div id="app"></div><div id="toast"></div>';
 let connected=online;Object.defineProperty(w.navigator,'onLine',{get:()=>connected});
 const uid=kind==='delivery'?'test-delivery':'test-collection';const session={access_token:'fixture-only',refresh_token:'fixture-only',expires_at:Math.floor(Date.now()/1000)+3600,user:{id:uid,app_metadata:{homologation:true}}};
 if(saved){for(const [k,v] of Object.entries(saved))w.localStorage.setItem(k,v);}else w.localStorage.setItem('fixture-session',JSON.stringify(session));
 w.CAMPO_CONFIG={url:'https://api.campo-test.invalid',key:'fixture',storage:'fixture-session',homolog:true};
 server||={calls:[],operations:new Map(),task:{id:'task-'+kind,profile_id:uid,kind,client:'UNIMED TESTE',sector:'SETOR TESTE',service_date:day(),status:'PENDENTE',window_start:'08:00:00',window_end:'09:00:00',revision:'fixture-revision',items:kind==='delivery'?[{product_id:'p1',name:'Lençol teste',par:20}]:[],bags:[]}};
 const fetched=async(url,options={})=>{if(!connected)throw new TypeError('Failed to fetch');const p=new URL(url).pathname;const body=options.body?JSON.parse(options.body):{};server.calls.push({p,body});let data={};
  if(p==='/auth/v1/user')data=session.user;
  else if(p.endsWith('campo_bootstrap'))data={user:{id:uid,name:'Profissional teste',role:kind==='delivery'?'Entregador':'Coletador',manager:false},tasks:[structuredClone(server.task)],catalog:[]};
  else if(p.endsWith('campo_submit')){if(!server.operations.has(body.p_operation_id))server.operations.set(body.p_operation_id,body);if(['delivery','collection'].includes(body.p_action))server.task.status='CONCLUIDO';data={status:'sent'};}
  else if(p==='/auth/v1/logout')data={};else throw Error('URL inesperada '+url);
  return new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json'}});
 };
 const ctx2d={scale(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},clearRect(){},drawImage(){}};
 w.HTMLCanvasElement.prototype.getContext=()=>ctx2d;w.HTMLCanvasElement.prototype.toDataURL=()=>png;w.HTMLCanvasElement.prototype.setPointerCapture=()=>{};w.HTMLCanvasElement.prototype.getBoundingClientRect=()=>({width:358,height:150,left:0,top:0});
 const timers=[];const intervals=[];const ctx=vm.createContext({window:w,document:w.document,navigator:w.navigator,localStorage:w.localStorage,indexedDB:idb,crypto:webcrypto,fetch:fetched,Response,AbortSignal,structuredClone,console,Date,URL,Blob,Event:w.Event,Image:class{set src(x){queueMicrotask(()=>this.onload?.());}},devicePixelRatio:1,confirm:()=>true,setInterval:f=>intervals.push(f),setTimeout:(f,ms)=>{const t=setTimeout(f,ms);t.unref();timers.push(t);return t;},clearTimeout});
 const mods=new Map();async function mod(file){if(mods.has(file))return mods.get(file);const m=new vm.SourceTextModule(await fs.readFile(file,'utf8'),{context:ctx,identifier:file});mods.set(file,m);await m.link(s=>mod(path.resolve(path.dirname(file),s)));return m;}
 const main=await mod(path.join(app,'campo.js'));await main.evaluate();await until(()=>w.document.querySelector('[data-exit]'));await until(()=>server.calls.some(x=>x.p.endsWith('campo_bootstrap'))||!online);
 const store=mods.get(path.join(app,'store.mjs')).namespace;
 return {w,server,store,intervals,idb,async open(){w.document.querySelector('[data-task]').click();await until(()=>w.document.querySelector(kind==='delivery'?'#receiver':'#weight'));},async input(sel,value){const el=w.document.querySelector(sel);el.value=value;el.dispatchEvent(new w.Event('input'));await until(async()=>{const d=await store.all('drafts');return !!d.length;});},snap(){return Object.fromEntries(Array.from({length:w.localStorage.length},(_,i)=>{const k=w.localStorage.key(i);return[k,w.localStorage.getItem(k)];}));},network(value){connected=value;w.dispatchEvent(new w.Event(value?'online':'offline'));},close(){for(const t of timers)clearTimeout(t);w.happyDOM.abort();}};
}
test('entrega: assinatura e campos sobrevivem aos ciclos e à reabertura offline; envia uma vez ao voltar',async()=>{
 let x=await setup();await x.open();await until(async()=>!(await x.store.all('queue')).length);
 await x.input('[data-stock]','3');await x.input('[data-delivered]','4');await x.input('#receiver','Recebedor teste');
 x.w.document.querySelector('#finish').click();await until(()=>x.w.document.querySelector('#toast').textContent.includes('assinatura'));assert.equal([...x.server.operations.values()].filter(e=>e.p_action==='delivery').length,0);
 const canvas=x.w.document.querySelector('#signature');canvas.onpointerdown({pointerId:1,clientX:20,clientY:20});canvas.onpointermove({clientX:120,clientY:60});canvas.onpointerup();await until(async()=>(await x.store.all('drafts'))[0]?.value.signature===png);
 const original=x.w.document.querySelector('#receiver');for(let i=0;i<5;i++)for(const run of x.intervals)await run();assert.equal(x.w.document.querySelector('#receiver'),original);assert.equal(original.value,'Recebedor teste');
 const args={kind:'delivery',idb:x.idb,saved:x.snap(),server:x.server,online:false};x.close();x=await setup(args);await x.open();assert.equal(x.w.document.querySelector('#receiver').value,'Recebedor teste');assert.equal(x.w.document.querySelector('[data-stock]').value,'3');assert.equal((await x.store.all('drafts'))[0].value.signature,png);
 x.w.document.querySelector('#finish').click();await until(async()=>(await x.store.all('queue')).some(e=>e.action==='delivery'));const event=(await x.store.all('queue')).find(e=>e.action==='delivery');assert.equal(event.payload.signature,png);assert.equal(x.server.task.status,'PENDENTE');assert.match(x.w.document.body.textContent,/aguardando envio/);
 x.w.document.querySelector('[data-exit]').click();await until(()=>x.w.document.querySelector('#toast').textContent.includes('envios aguardando'));assert.ok(x.w.localStorage.getItem('fixture-session'));
 x.network(true);await until(async()=>!(await x.store.all('queue')).length);x.network(true);await new Promise(r=>setTimeout(r,30));const received=[...x.server.operations.values()].filter(e=>e.p_action==='delivery');assert.equal(received.length,1);assert.equal(received[0].p_occurred_at,event.occurred_at);assert.equal(received[0].p_payload.signature,png);assert.equal(received[0].p_payload.items[0].delivered,4);x.close();
});
test('coleta: rascunho com dois sacos, fila offline, reconexão e saída sem apagar dados de outra conta',async()=>{
 let x=await setup({kind:'collection'});await x.open();await until(async()=>!(await x.store.all('queue')).length);x.network(false);
 for(const value of ['12,5','7,5']){await x.input('#weight',value);x.w.document.querySelector('#add-bag').click();await until(()=>x.w.document.querySelector('#weight').value==='');}
 await until(async()=>(await x.store.all('drafts'))[0]?.value.bags.length===2);
 const args={kind:'collection',idb:x.idb,saved:x.snap(),server:x.server,online:false};x.close();x=await setup(args);await x.open();assert.match(x.w.document.querySelector('.collect-total').textContent,/20,0/);assert.match(x.w.document.querySelector('.collect-total').textContent,/2 sacos/);
 x.w.document.querySelector('#finish').click();await until(async()=>(await x.store.all('queue')).some(e=>e.action==='collection'));assert.notEqual(x.server.task.status,'CONCLUIDO');x.network(true);await until(async()=>!(await x.store.all('queue')).length);assert.equal([...x.server.operations.values()].filter(e=>e.p_action==='collection').length,1);
 await x.store.put('drafts',{key:'another:task',user:'another',value:{receiver:'Outra conta'}});x.w.document.querySelector('[data-exit]').click();await until(()=>x.w.document.querySelector('#campo-login'));assert.equal(x.w.localStorage.getItem('fixture-session'),null);assert.equal((await x.store.all('drafts'))[0].user,'another');assert.doesNotMatch(x.w.document.querySelector('#app').textContent,/Profissional teste|SETOR TESTE/);x.close();
});
