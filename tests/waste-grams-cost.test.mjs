import test from 'node:test';
import assert from 'node:assert/strict';
import {wasteGramsPerTriagedKg,wasteIndicatorRows,wasteGramSeries} from '../waste-audit-chart-v1.mjs';

test('kg de resíduo e kg de roupa na escala centesimal conservam a razão em g/kg',()=>{
  assert.equal(wasteGramsPerTriagedKg(250000,10000000),25);
  assert.equal(wasteGramsPerTriagedKg(2500,100000),25);
  assert.equal(wasteGramsPerTriagedKg(0,100000),0);
  for(const sorted of [null,undefined,0,-1,NaN,Infinity])assert.equal(wasteGramsPerTriagedKg(1,sorted),null);
  for(const weight of [null,undefined,-1,NaN,Infinity])assert.equal(wasteGramsPerTriagedKg(weight,1000),null);
});

test('mostra os dois pesos por kg e o custo por kg separadamente, sem somar coletoras ao lixo GAO',()=>{
  const rows=wasteIndicatorRows([{
    label:'nov. de 2026',partial:false,weights:[150000,100000],triaged:240000,totalSorted:10000000,
    triageCost:{perKg:.0139},rows:[{crm_triage:[null,10000000]}],
  }]);
  assert.deepEqual(rows,[{label:'nov. de 2026',collected:'25 g/kg',gao:'24 g/kg',cost:'R$ 0,0139/kg',coverage:'Base do período'}]);
});

test('não apresenta falta de base como zero e identifica a coletora ausente',()=>{
  const [row]=wasteIndicatorRows([{
    label:'S50/2026',partial:true,weights:[150000,null],triaged:null,totalSorted:null,
    triageCost:{perKg:null},rows:[{}],
  }]);
  assert.equal(row.collected,'Sem base CRM');
  assert.equal(row.gao,'Sem base CRM');
  assert.equal(row.cost,'Sem base');
  assert.equal(row.coverage,'Base parcial / conferir cobertura');
});

test('linhas de g/kg seguem a comparação, preservam lacunas e não somam GAO às coletoras',()=>{
  const points=[
    {weights:[150000,100000],triaged:240000,totalSorted:10000000},
    {weights:[200000,null],triaged:180000,totalSorted:null},
    {weights:[0,100000],triaged:90000,totalSorted:5000000},
  ];
  assert.deepEqual(wasteGramSeries(points,[2,3]),[
    {index:2,values:[25,null,20]}, {index:3,values:[24,null,18]},
  ]);
  assert.deepEqual(wasteGramSeries(points,[0,1]),[
    {index:0,values:[15,null,0]}, {index:1,values:[10,null,20]},
  ]);
});
