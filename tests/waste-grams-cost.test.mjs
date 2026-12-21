import test from 'node:test';
import assert from 'node:assert/strict';
import {wasteGramsPerTriagedKg,wasteIndicatorRows} from '../waste-audit-chart-v1.mjs';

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
