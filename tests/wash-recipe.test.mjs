import test from 'node:test';
import assert from 'node:assert/strict';
import { audit, costs, hydraulic, isoWeek, recipeStatus } from '../wash-recipe-rules.mjs';

const base = {load:60,channelsComplete:true,channels:[
  {code:'A',chamber:10,dose:2,unit:'g/kg',delay:8},
  {code:'B',chamber:11,dose:1,unit:'ml/kg',delay:5},
  {code:'C',dose:0}
],chambers:[{chamber:10,waterDelay:10},{chamber:11,waterDelay:5}]};
const prices = [
  {code:'A',unit:'L',pack:10,amount:100,density:2,validFrom:'2026-11-01'},
  {code:'A',unit:'L',pack:10,amount:200,density:2,validFrom:'2027-01-01'},
  {code:'B',unit:'kg',pack:20,amount:400,density:1.2,validFrom:'2026-12-01'}
];
test('retardos reais, margem e conexão sem mapeamento',()=>{
  const rows=audit(base,4);
  assert.deepEqual(rows.map(x=>[x.status,x.suggested]),[['Vermelho',14],['Amarelo',9],['Inativo',null]]);
  assert.equal(recipeStatus(rows),'Não conforme');
  assert.equal(audit({...base,channels:[{code:'B',connection:11,dose:1,delay:5}]})[0].status,'Pendente');
  assert.equal(audit({...base,channels:[{...base.channels[0],delay:11}]})[0].status,'Verde');
});

test('preço retroativo e conversão de densidade nos dois sentidos',()=>{
  const c=costs(base,prices,'2026-12-01');
  assert.equal(c.perKg,0.034);
  assert.equal(c.perTon,34);
  assert.ok(Math.abs(c.perLoad-2.04)<0.00001);
  assert.equal(c.rows[0].quantityTon,2);
  assert.equal(c.rows[1].quantityTon,1);
  assert.equal(costs(base,prices,'2027-01-01').perTon,44);
});

test('totais ausentes quando preço, unidade, densidade ou canal estiverem pendentes',()=>{
  assert.equal(costs(base,prices,'2026-11-30').perKg,null);
  assert.equal(costs(base,prices.map(x=>({...x,density:null})),'2026-12-01').perKg,null);
  assert.equal(costs({...base,channelsComplete:false},prices,'2026-12-01').perKg,null);
  assert.equal(costs({...base,channels:base.channels.map(x=>({...x,unit:null}))},prices,'2026-12-01').perKg,null);
});

test('água programada, limites por carga e custo do reúso',()=>{
  const r={waterComplete:true,load:20,chambers:[
    {additions:2,valves:[{source:'nova',ratio:2,min:60,max:120},{source:'tanque1',ratio:3,min:0,max:100}]}
  ]};
  const a=hydraulic(r,{freshRate:10,treatment:0,recovery:4,effluent:0,effluentRatio:0});
  assert.equal(a.fresh,4);assert.equal(a.reused,6);
  assert.equal(a.ton,10000);assert.equal(a.load,240);assert.equal(a.pct,60);
  assert.equal(a.cost,0.084);assert.equal(a.savings,0.036);
  assert.equal(hydraulic(r,{freshRate:10}).cost,null);
  assert.equal(hydraulic({...r,waterComplete:false}).total,null);
});

test('ISO semana mantém o ano correto nos limites de dezembro e janeiro',()=>{
  assert.equal(isoWeek('2027-01-01'),'2026-W53');
  assert.equal(isoWeek('2027-01-04'),'2027-W01');
});
