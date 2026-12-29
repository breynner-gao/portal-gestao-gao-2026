import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../supabase-auth-v1.js',import.meta.url),'utf8');

for(const allowed of [true,false])test('restored session enables portal rendering only for a validated test account: '+allowed,async()=>{
 const session={access_token:'test-only',expires_at:Math.floor(Date.now()/1000)+3600};
 const store=new Map([['sb-aotvwmuddqkqrvadngsn-auth-token',JSON.stringify(session)]]);
 const ctx={console,Date,JSON,Promise,URLSearchParams,AbortSignal,setTimeout,clearTimeout,
  localStorage:{getItem:k=>store.get(k),removeItem:k=>store.delete(k)},
  location:{reload(){}},navigator:{},addEventListener(){},
  document:{readyState:'complete',body:{dataset:{}},getElementById:()=>({}),
   createElement:()=>({}),head:{appendChild(){}}},
  fetch:async()=>({ok:true,json:async()=>({app_metadata:{homologation:allowed}})})};
 ctx.window=ctx;vm.createContext(ctx);vm.runInContext(source,ctx);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(ctx.GAO_AUTHENTICATED===true,allowed);
 assert.equal(ctx.GAO_HOMOLOG_AUTHENTICATED===true,allowed);
 assert.equal(ctx.document.body.dataset.gaoAuthorized==='true',allowed);
 if(allowed)assert.equal((await ctx.GAO_AUTH_READY).access_token,session.access_token);
 else assert.equal(store.size,0);
});
