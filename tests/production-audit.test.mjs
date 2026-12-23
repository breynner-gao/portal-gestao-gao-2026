import {test} from 'node:test';
import assert from 'node:assert/strict';
import '../chemical-cost-audit-v1.js';
import '../laundry-delivery-time-v1.js';
import {weeklyRows, summary} from '../chemical-week-dashboard-v1.mjs';
import {movementRows} from '../linen-management-views-v1.mjs';
import {validSampleDate} from '../chemical-analysis-rules-v1.mjs';

test('recorte legado auditado fecha custo, contribuições e desvio contra a meta', ()=>{
  const cost=GAOChemicalCost.summarize([{cost:155327.798598,weight:1276065.26,tunnel:93578.64,extractors:61749.158598}]);
  assert.equal(cost.rate,0.1217240242070378);
  assert.equal(cost.limit.toFixed(3),'127606.526');
  assert.equal(cost.deviation.toFixed(6),'27721.272598');
  assert.ok(Math.abs(cost.tunnel+cost.extractors-cost.rate)<1e-12);
  assert.equal(GAOChemicalCost.target.reaisPerKg,0.10);
});

test('pondera a razão e conserva ausência de peso ou de preço', ()=>{
  const result=GAOChemicalCost.summarize([
    {cost:10,weight:100},{cost:10,weight:25},{cost:null,weight:30},{cost:99,weight:0}
  ]);
  assert.equal(result.rate,.16);
  assert.equal(result.excluded,2);
  assert.equal(GAOChemicalCost.summarize([{cost:null,weight:10}]).rate,null);
});

test('prioriza ISO por cobertura usando os kg normalizados no banco', ()=>{
  const base={week_year:2026,calendar_basis:'ISO',chemical_consumptions:[{calculated_cost:120,consumption_liters:1}]};
  const rows=weeklyRows([],[
    {...base,week_number:48,sunday:'2026-11-23',saturday:'2026-11-29',chemical_week_metrics:{kg_crm:104975}},
    {...base,week_number:49,sunday:'2026-11-30',saturday:'2026-12-06',chemical_week_metrics:{kg_crm:94112}},
    {...base,week_number:50,calendar_basis:'LEGACY',sunday:'2026-12-06',saturday:'2026-12-12',chemical_week_metrics:{kg_crm:100000}}
  ]);
  assert.equal(rows.length,2);
  assert.equal(rows[1].originalWeight,94112);
  assert.equal(rows[1].weight,94112);
  assert.equal(summary(rows).rateWeeks,2);
});

test('uma solicitação com sugestões repetidas e quatro eventos distintos preserva o saldo', ()=>{
  const version='2026-12-13T12:00:00Z';
  const request={id:'audit-target',product_key:'ID:2582',direction:'return',planned:812,snapshot_version:version};
  const proposals=Array.from({length:17},()=>({product_key:request.product_key,direction:request.direction,planned:812}));
  const events=[200,200,170,175].map((quantity,i)=>({id:String(i),request_id:request.id,quantity,stock_version:version,occurred_at:version}));
  const [row,...extra]=movementRows(proposals,[request],events.concat(events[0]),[],version);
  assert.equal(extra.length,0);
  assert.equal(row.done,745);
  assert.equal(row.remaining,67);
});

test('São Paulo, meia-noite, mesma hora, importação sem fuso e cronologia inválida', ()=>{
  const {executionInstant, duration, summarize}=GAODeliveryTime;
  const first=executionInstant('2026-12-13','23:55'), last=executionInstant('2026-12-14','00:05');
  assert.equal(first,'2026-12-14T02:55:00.000Z');
  assert.equal(duration(first,last).minutes,10);
  assert.equal(duration(first,first).minutes,0);
  assert.equal(duration(last,first).reason,'fim anterior ao início');
  assert.equal(duration('2026-12-13T23:55:00',last).minutes,null);
  assert.equal(duration(first,first,'[LANÇAMENTO GERENCIAL]').minutes,null);
  assert.equal(summarize([{started_at:last,completed_at:first},{started_at:first,completed_at:last}]).mean,10);
});

test('data de análise fora do recorte operacional permanece pendente', ()=>{
  assert.equal(validSampleDate('0006-12-01'),false);
  assert.equal(validSampleDate('2026-02-30'),false);
  assert.equal(validSampleDate('2026-12-01'),true);
});
