import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {hospitalWasteGrams} from '../waste-audit-chart-v1.mjs';
import {groupAuditRows,kgRate,rankOccurrences} from '../relave-auditoria-v1.mjs';

test('resíduo hospitalar exige categoria homologada, mesmo período e base positiva',()=>{
 const valid={hospitalWasteKg:35,hospitalSortedKg:10000,validated:true,samePeriod:true};
 assert.equal(hospitalWasteGrams(valid),3.5);
 assert.equal(hospitalWasteGrams({...valid,hospitalWasteKg:0}),0);
 assert.equal(hospitalWasteGrams({...valid,hospitalSortedKg:0}),null);
 assert.equal(hospitalWasteGrams({...valid,samePeriod:false}),null);
 assert.equal(hospitalWasteGrams({...valid,validated:false}),null);
 assert.equal(hospitalWasteGrams({}),null);
});

test('relave separa zero informado e dado ausente e lista os motivos pelo kg registrado',()=>{
 const rows=[{date:'2026-12-02',items:[{reason:'Rasgado',weight:4}]},
  {date:'2026-12-04',items:null},
  {date:'2026-12-11',items:[{reason:'Amarelado',weight:10}]},
  {date:'2026-12-14',items:[{reason:'Invalida',weight:99}],auditOnly:true}];
 assert.deepEqual(groupAuditRows(rows,date=>date).map(([day])=>day),['2026-12-02','2026-12-04','2026-12-11']);
 assert.deepEqual(rankOccurrences(rows,'reason'),[['Amarelado',10],['Rasgado',4]]);
 assert.equal(kgRate(null,100),null);
 assert.equal(kgRate(10,0),null);
 assert.equal(kgRate(0,100),0);
});

test('estimativa exige conciliação e sinaliza valor fora de faixa sem ajustar',async()=>{
 const source=await readFile(new URL('../dev/weekly-loading-estimate.js',import.meta.url),'utf8');
 const calculate=runInNewContext(source+';weeklyLoadingEstimate');
 const good={crm:180,tunnel:100,extractor:100,scope:true,workInProcess:true,relave:true};
 assert.equal(calculate(good).rate,80);
 assert.equal(calculate({...good,workInProcess:false}).rate,null);
 assert.equal(calculate({...good,extractor:0}).rate,null);
 assert.equal(calculate({...good,crm:90}).rate,-10);
 assert.match(calculate({...good,crm:220}).status,/conferir/);
});
