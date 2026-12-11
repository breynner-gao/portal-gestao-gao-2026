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
