import test from 'node:test';
import assert from 'node:assert/strict';
import {collectionEvents,collectionIntervals,weeklyCollectionIntervals} from '../waste-collection-intervals-v1.mjs';

const weekFor=day=>day<'2026-12-07'?'2026-S49':'2026-S50';
const ind=(date,protocol='12301')=>({date,carrier:'INDCOM',protocol,weight:10000,cents:21800});
const bio=(date,protocol='12302')=>({date,carrier:'BIOREVERSE',protocol,weight:8000,cents:13600});
const crm=(date,triaged)=>({d:date,w:weekFor(date),crm_triage:[2000,triaged]});

test('alterna as coletoras, exclui o dia anterior e fecha na semana da coleta',()=>{
  const events=[ind('2026-12-07'),bio('2026-12-08'),ind('2026-12-05')];
  const daily=[crm('2026-12-06',140000),crm('2026-12-07',160000),crm('2026-12-08',200000)];
  const [first,monday,tuesday]=collectionIntervals(events,daily,weekFor);
  assert.equal(first.triaged,null);
  assert.equal(monday.start,'2026-12-06');
  assert.equal(monday.triaged,300000);
  assert.equal(tuesday.triaged,200000);
  const result=weeklyCollectionIntervals([monday,tuesday],daily.slice(1))[0];
  assert.equal(result.week,'2026-S50');
  assert.equal(result.gaotriaged,360000);
  assert.equal(result.gaowaste,4000);
  assert.equal(result.carriers[0].perTriagedKg,21800/300000);
  assert.equal(result.carriers[0].perWasteKg,2.18);
  assert.equal(result.carriers[1].perWasteKg,1.70);
});

test('preserva custo e lixo coletado sem estimar triagem faltante ou dividir duas empresas no mesmo dia',()=>{
  const intervals=collectionIntervals([ind('2026-12-05'),bio('2026-12-07'),ind('2026-12-08'),bio('2026-12-08')],
    [crm('2026-12-07',150000),crm('2026-12-08',180000)],weekFor);
  assert.match(intervals[1].reason,/Triagem incompleta/);
  assert.match(intervals[2].reason,/Duas coletoras/);
  const result=weeklyCollectionIntervals(intervals.slice(1),[])[0];
  assert.equal(result.carriers[1].perWasteKg,1.70);
  assert.equal(result.carriers[1].perTriagedKg,null);
});

test('mantém a coleta do histórico uma vez quando o mesmo dia, empresa e peso constam no MTR avulso',()=>{
  const event={...ind('2026-12-07'),weight:100};
  const archive={indicom:[['2026-12-07','2026-S50','arquivo',null,10000]],bioreverse:[]};
  assert.equal(collectionEvents(archive,[event],()=>({cents:21800})).length,1);
});

test('concilia lixo do CRM com a soma das empresas e preserva desvios opostos',async()=>{
  const {collectionDivergences}=await import('../waste-collection-intervals-v1.mjs');
  const rows=[
    {date:'2026-12-11',start:'2026-12-11',week:'2026-S50',gaoWaste:32000,items:[ind('2026-12-11')]},
    {date:'2026-12-12',start:'2026-12-12',week:'2026-S50',gaoWaste:4000,items:[{...bio('2026-12-12'),weight:26000}]}
  ];
  const report=collectionDivergences(rows);
  assert.deepEqual(report.weekly[0].weights,[10000,26000]);
  assert.equal(report.weekly[0].gaoWaste,36000);
  assert.equal(report.weekly[0].delta,0);
  assert.equal(report.weekly[0].outliers,2);
  assert.equal(report.details[0].delta,-22000);
  assert.equal(report.details[1].rate,5.5);
});

test('mantém peso ou comprovante ausente como pendência e usa GAO zerado sem percentual',async()=>{
  const {collectionDivergences}=await import('../waste-collection-intervals-v1.mjs');
  const intervals=collectionIntervals([ind('2026-12-05'),bio('2026-12-07'),ind('2026-12-08')],
    [{d:'2026-12-07',crm_triage:[5000,100000]},{d:'2026-12-08',crm_triage:[0,null]}],weekFor);
  const report=collectionDivergences(intervals.slice(1));
  assert.equal(report.details[0].delta,null);
  assert.equal(report.details[1].delta,10000);
  assert.equal(report.details[1].rate,null);
  assert.equal(report.weekly[0].delta,null);
  assert.equal(report.weekly[0].pending,1);
  const uncertain=collectionDivergences([{...intervals[2],items:[{...ind('2026-12-08'),status:'PDF indisponível'}]}]);
  assert.equal(uncertain.details[0].delta,null);
  assert.equal(uncertain.details[0].pendingEvidence,true);
});
