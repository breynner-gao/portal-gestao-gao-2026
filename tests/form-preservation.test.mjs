import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import {pathToFileURL} from 'node:url';
const {parseHTML}=await import(pathToFileURL(process.env.LINKEDOM_MODULE).href);
const code=fs.readFileSync(new URL('../form-preservation-v1.js',import.meta.url),'utf8');
function setup(storage=new Map(),user='u1'){
 const {document,HTMLElement,Event}=parseHTML('<html><body><main class="gao-main"></main></body></html>');HTMLElement.prototype.getClientRects=function(){return [{}]};
 const timers=[],listeners={};let reloads=0;
 const localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k),key:i=>[...storage.keys()][i],get length(){return storage.size}};
 const c={document,localStorage,location:{host:'homolog.test',pathname:'/rouparia/rotas',search:'',hash:'',reload(){reloads++}},setInterval:(fn,ms)=>{timers.push({fn,ms});return timers.length},setTimeout:()=>1,clearTimeout(){},MutationObserver:class{observe(){}},console,Date,Event,URL,confirm:()=>true,addEventListener:(event,fn)=>listeners[event]=fn,GAO_AUTHENTICATED:true,GAO_AUTH_SESSION:{user:{id:user}},fetch:async()=>({ok:false})};c.window=c;
 vm.runInNewContext(code,c);return {c,document,guard:c.GAO_FORM_GUARD,timers,listeners,storage,reloads:()=>reloads};
}
function delivery(s){s.document.querySelector('main').innerHTML='<article class="v622-open" data-gao-draft="delivery:1:2026-12-29" data-gao-draft-meta="{}"><div class="v622-detail"><input class="v622-qtd" data-product="p1" value="10"><input type="password" value="secret"><canvas class="v622-signature"></canvas></div></article>';const scope=s.document.querySelector('article'),input=scope.querySelector('input'),canvas=scope.querySelector('canvas');canvas.dataset.signed='1';canvas.toDataURL=()=> 'data:image/png;base64,TEST_SIGNATURE';return {scope,input,canvas};}
test('cinco minutos de timers não removem campos nem assinatura; atualização volta após fechar',()=>{
 const s=setup(),{scope,input,canvas}=delivery(s);input.value='77';s.guard.changed({target:input});let updates=0;s.guard.interval(()=>{updates++;scope.replaceChildren()},60000);
 const callback=s.timers.find(t=>t.ms===60000&&s.timers.indexOf(t)>1).fn;for(let minute=0;minute<5;minute++)callback();
 assert.equal(updates,0);assert.equal(input.value,'77');assert.equal(canvas.dataset.signed,'1');assert.equal(s.document.querySelector('canvas'),canvas);
 s.guard.saved(scope);scope.remove();s.timers.find(t=>t.ms===1000).fn();assert.equal(updates,1);
});
test('rascunho entrega recupera quantidade e assinatura, isolado por usuário',()=>{
 const s=setup(),d=delivery(s);d.input.value='42';s.guard.changed({target:d.input});s.guard.saveAll();assert.ok(![...s.storage.values()].join('').includes('secret'));
 const r=setup(s.storage),next=delivery(r);next.canvas.dataset.signed='';let signature;next.canvas.gaoRestoreSignature=value=>signature=value;r.guard.restore();assert.equal(next.input.value,'42');assert.equal(signature,'data:image/png;base64,TEST_SIGNATURE');
 const other=setup(s.storage,'u2'),unrelated=delivery(other);other.guard.restore();assert.equal(unrelated.input.value,'10');
});
test('rascunho da coleta sobrevive recarga e é removido somente após salvar',()=>{
 const s=setup();s.document.querySelector('main').innerHTML='<div class="g61-modal" data-gao-draft="collection:r1" data-gao-draft-meta="{&quot;runId&quot;:&quot;r1&quot;}"><div role="dialog"><input id="g61-bag" value="3"><input id="g61-weight" value="12.345"></div></div>';
 const scope=s.document.querySelector('.g61-modal');s.guard.changed({target:scope.querySelector('#g61-weight')});s.guard.saveAll();assert.equal(s.guard.latest('collection').meta.runId,'r1');
 scope.querySelector('#g61-weight').value='';s.guard.restore();assert.equal(scope.querySelector('#g61-weight').value,'12.345');s.guard.saved(scope);assert.equal(s.guard.latest('collection'),null);
});
test('recarregar com alterações avisa e versão nova só recarrega por clique',()=>{
 const s=setup(),{input}=delivery(s);s.guard.changed({target:input});const event={preventDefault(){this.blocked=true}};s.listeners.beforeunload(event);assert.equal(event.blocked,true);assert.equal(event.returnValue,'Você tem alterações não salvas');
 s.guard.versionAvailable();assert.equal(s.reloads(),0);assert.equal(s.document.querySelector('#gao-new-version').textContent,'Nova versão disponível — atualizar');s.document.querySelector('#gao-new-version').click();assert.equal(s.reloads(),1);const explicit={preventDefault(){this.blocked=true}};s.listeners.beforeunload(explicit);assert.equal(explicit.blocked,undefined);
});
test('formulário de outro módulo também pausa atualização',()=>{
 const s=setup();s.document.querySelector('main').innerHTML='<form><textarea name="analise"></textarea></form>';assert.equal(s.guard.busy(),true);let calls=0;assert.equal(s.guard.defer('quality',()=>calls++),true);assert.equal(calls,0);assert.match(s.document.body.textContent,/Atualização pausada enquanto você preenche/);
});
test('filtros não viram alterações não salvas nem bloqueiam o carregamento da seleção',()=>{
 const s=setup();s.document.querySelector('main').innerHTML='<div class="v622-controls"><select><option>Cliente</option></select></div>';s.guard.changed({target:s.document.querySelector('select')});assert.equal(s.guard.hasChanges(),false);assert.equal(s.guard.busy(),false);
});
test('renovação de token mantém DOM e não recarrega; token concorrente é adotado',async()=>{
 const source=fs.readFileSync(new URL('../supabase-auth-v1.js',import.meta.url),'utf8'),session={access_token:'a',refresh_token:'r',expires_at:1,user:{id:'u1'}};let value=JSON.stringify(session),reloads=0;
 const ctx={console,Date,AbortController,AbortSignal,URLSearchParams,setInterval(){},setTimeout:()=>1,clearTimeout(){},location:{reload:()=>reloads++},localStorage:{getItem:()=>value,setItem:(k,v)=>value=v,removeItem:()=>value=null},document:{readyState:'loading',addEventListener(){},body:{dataset:{}},getElementById:()=>null},navigator:{},addEventListener(){},fetch:async()=>({ok:true,json:async()=>({...session,access_token:'b',refresh_token:'r2',expires_in:3600})})};ctx.window=ctx;
 vm.runInNewContext(source,ctx);const result=await ctx.GAO_REFRESH_SESSION();assert.equal(result.access_token,'b');assert.equal(reloads,0);ctx.GAO_REAUTHENTICATE('a');assert.equal(ctx.GAO_AUTH_SESSION.access_token,'b');assert.equal(reloads,0);
});
