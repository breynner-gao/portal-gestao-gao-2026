import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import '../chemical-cost-audit-v1.js';
import {homeIndicators} from '../homolog-home-dashboard.mjs';

test('cards usam o mesmo período e excluem ocorrência do cliente e banho sem medição',()=>{
 const weeks=[{start:'2026-11-02',end:'2026-11-08',cost:10,weight:100},{start:'2026-11-09',end:'2026-11-15',cost:30,weight:200}];
 const row={kind:'internal',date:'2026-11-04',sorted:100,items:[{weight:2}]};
 const data=homeIndicators(weeks,[row,{...row,kind:'customer',items:[{weight:99}]},{...row,date:'2026-10-04'},{...row,items:null}]);
 assert.equal(data.cost,40);assert.equal(data.weight,300);assert.equal(data.rate,40/300);
 assert.equal(data.relave,2);assert.equal(data.relaveBase,100);assert.equal(data.relavePending,1);
 assert.equal(data.first,'2026-11-02');assert.equal(data.last,'2026-11-15');
 assert.equal(homeIndicators(weeks,[]).relave,null);
});

test('antes do login só faixa, autenticação e carregador são executáveis',()=>{
 for(const path of ['index.html','faccao.html','indicadores.html','portal-gestao-gao-v316-indicadores-loop-fix/index.html','dev/faction-recipe-preview.html']){
  const html=fs.readFileSync(new URL('../'+path,import.meta.url),'utf8');
  const scripts=[...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  for(const [,attrs] of scripts){
   if(attrs.includes('application/gao-auth')){assert.ok(!/\ssrc=/.test(attrs));continue;}
   assert.match(attrs,/(homologation-guard|supabase-auth-v1|homolog-auth-loader)\.js/,path);
  }
  assert.doesNotMatch(html,/155\.327,80|155327\.798598|12,17 centavos|2,62%/);
 }
 const cost=fs.readFileSync(new URL('../chemical-cost-audit-v1.js',import.meta.url),'utf8');
 assert.doesNotMatch(cost,/auditedLegacy|155327|1276065/);
});

test('guarda bloqueia consulta sem sessão, inclusive histórico, antes de chamar a rede',async()=>{
 let calls=0;
 const context={window:{fetch:async()=>{calls++;return {};}},document:{createElement:()=>({}),head:{append(){}},documentElement:{},body:null,getElementById:()=>null,addEventListener(){}},MutationObserver:class{observe(){}},URL,Request,location:{href:'https://homolog.example/',origin:'https://homolog.example'},Promise,Error};
 vm.runInNewContext(fs.readFileSync(new URL('../homologation-guard.js',import.meta.url),'utf8'),context);
 for(const path of ['/homolog-chemical-history','https://aotvwmuddqkqrvadngsn.supabase.co/rest/v1/chemical_weeks','/assets/anything.json'])await assert.rejects(context.window.fetch(path),/Entre na homologação/);
 assert.equal(calls,0);
 await context.window.fetch('https://aotvwmuddqkqrvadngsn.supabase.co/auth/v1/user');assert.equal(calls,1);
});
