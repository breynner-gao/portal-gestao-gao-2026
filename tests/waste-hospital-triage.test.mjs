import test from 'node:test';
import assert from 'node:assert/strict';
import {hospitalPeriodMetrics} from '../waste-hospital-triage-v1.mjs';
const source={days:[{date:'2026-11-01',hospital:1000,hotel:100,internal:20,unclassified:3,orders:4},{date:'2026-11-02',hospital:2000,hotel:200,internal:40,unclassified:6,orders:8}]};
test('mesmo período; converte centésimos de kg e centavos uma única vez',()=>{
 const r=hospitalPeriodMetrics(source,[{date:'2026-11-01',weight:2500,cents:5000},{date:'2026-11-02',weight:5000,cents:9000}],d=>d==='2026-11-01');
 assert.equal(r.hospitalKg,1000);assert.equal(r.collectedKg,25);assert.equal(r.gramsPerHospitalKg,25);assert.equal(r.reaisPerHospitalKg,.05);assert.equal(r.orders,4);assert.equal(r.hospitalExclusiveValidated,false);
});
test('não transforma custo ou peso faltante em zero nem soma categorias à hospitalar',()=>{
 const r=hospitalPeriodMetrics(source,[{date:'2026-11-01',weight:null,cents:null}],()=>true);
 assert.equal(r.hospitalKg,3000);assert.equal(r.gramsPerHospitalKg,null);assert.equal(r.reaisPerHospitalKg,null);assert.equal(r.unclassifiedKg,9);
});
test('custo mensal incompleto é indisponível; competência completa usa reais',()=>{
 const incomplete=hospitalPeriodMetrics(source,[],()=>true,{total:5000,missing:['Bioreverse'],dayLimit:null});assert.equal(incomplete.reaisPerHospitalKg,null);
 const complete=hospitalPeriodMetrics(source,[],()=>true,{total:6000,missing:[],dayLimit:null});assert.equal(complete.reaisPerHospitalKg,.02);
});
test('período sem triagem não produz indicador',()=>{
 const r=hospitalPeriodMetrics(source,[{date:'2026-12-01',weight:2500,cents:5000}],d=>d.startsWith('2026-12'));
 assert.equal(r.hospitalKg,null);assert.equal(r.gramsPerHospitalKg,null);assert.equal(r.reaisPerHospitalKg,null);
});
test('coleta posterior ao corte da triagem não entra no numerador',()=>{
 const r=hospitalPeriodMetrics({...source,from:'2026-11-01',to:'2026-11-02'},[{date:'2026-11-01',weight:2500,cents:5000},{date:'2026-11-03',weight:90000,cents:999999}],()=>true);
 assert.equal(r.collectedKg,25);assert.equal(r.costReais,50);assert.equal(r.collections,1);
});
