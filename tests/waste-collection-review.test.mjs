import test from 'node:test';
import assert from 'node:assert/strict';
import {parseIndcomPreNote, comparePreNote, recordWeightReviews, weightReviewIsCurrent} from '../waste-collection-review-v1.mjs';

const notes = [[
  'Empresa: 0001 - INDCOM AMBIENTAL LTDA',
  '14/11/2026 0000056320 0000791050 Ok 520418/2026 88,2 0 88,2',
  '21/11/2026 0000056441 0000793408 Ok 522173/2026 0 0 0',
  'Totais > 88,2 0 88,2'
]];
const row = {id:'1', company:'INDCOM', date:'2026-11-14', manifestKg:'88.2', environmentProtocol:'2611018809'};

test('confere peso sem exigir igualdade do manifesto com o protocolo ambiental', () => {
  const lines = parseIndcomPreNote(notes);
  const comparison = comparePreNote(lines,[row]);
  assert.deepEqual(comparison.map(item => item.status),['match','missing']);
  assert.equal(comparison[1].cents,0);
});

test('não confirma lote divergente, ambíguo ou alterado', () => {
  const lines = parseIndcomPreNote(notes);
  assert.throws(() => parseIndcomPreNote([[...notes[0].slice(0,3),'Totais > 80,2 0 80,2']]));
  assert.equal(comparePreNote(lines,[{...row,manifestKg:'80.2'}])[0].status,'different');
  assert.equal(comparePreNote(lines,[row,{...row,id:'2'}])[0].status,'ambiguous');
  assert.throws(() => recordWeightReviews({entries:[row],deleted:['1']},lines,['1'],'nota.pdf','operador','2026-12-10'));
});

test('validação em lote preserva o lançamento e perde vigência se o peso mudar', () => {
  const lines = parseIndcomPreNote(notes);
  const state = {entries:[{...row,billingStatus:'PENDENTE',environmentStatus:'LANCADO'}],deleted:[]};
  const updated = recordWeightReviews(state,lines,['1'],'nota.pdf','operador','2026-12-10');
  const [reviewed] = updated.entries;
  assert.equal(reviewed.billingStatus,'PENDENTE');
  assert.equal(reviewed.environmentStatus,'LANCADO');
  assert.equal(comparePreNote(lines,[reviewed])[0].status,'reviewed');
  assert.equal(weightReviewIsCurrent({...reviewed,manifestKg:80}),false);
});
