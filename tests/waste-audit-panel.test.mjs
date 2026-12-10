import test from 'node:test';
import assert from 'node:assert/strict';
import {panelRowsWithIndcomDocuments} from '../waste-audit-panel-v1.mjs';

test('cartão documental usa o manifesto anual no lugar da linha antiga e inclui datas ausentes', () => {
  const records = [
    {d:'2026-11-05',w:'2026-S45',v:[5510,36260,0,36260,0,0,36260,null],pdf:[['520860','788220',36260]]},
    {d:'2026-11-07',w:'2026-S45',v:[4359,null,null,null,null,null,null,null]}
  ];
  const indicom = [
    ['2026-11-05','2026-S45','00520860/2026','788220',36260,'Validado'],
    ['2026-11-07','2026-S45','00518917/2026','788859',0],
    ['2026-11-12','2026-S46','00519473/2026','789781',53480,'Validado'],
    ['2026-11-14','2026-S46','00520418/2026','791050',8820,'Possível duplicidade operacional'],
    ['2026-11-17','2026-S47','00521088/2026','791670',37390],
    ['2026-11-19','2026-S47','00521627/2026','792426',15000],
    ['2026-11-24','2026-S48','00522763/2026','794086',39560],
    ['2026-11-26','2026-S48','00523221/2026','794646',11860]
  ];
  const rows = panelRowsWithIndcomDocuments(records,{indicom});
  assert.equal(rows.reduce((sum,row) => sum+row.v[6],0),202370);
  assert.equal(rows.flatMap(row=>row.pdf).length,8);
  assert.equal(rows.find(row=>row.d==='2026-11-14').pdf[0][4],'Possível duplicidade operacional');
  assert.equal(rows[0].v[3],36260);
  assert.equal(rows[1].v[6],0);
  assert.equal(panelRowsWithIndcomDocuments(records,null)[0].v[6],36260);
  assert.equal(panelRowsWithIndcomDocuments(records,null)[1].v[6],null);
});
