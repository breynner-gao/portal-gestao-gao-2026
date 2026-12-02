import {test} from 'node:test';
import assert from 'node:assert/strict';
import {weeklyRows, recipeWeeks, summary} from '../chemical-week-dashboard-v1.mjs';

const entry = (week_number, calendar_basis, kg_crm, chemical_consumptions) => ({
  week_year:2026, week_number, calendar_basis,
  sunday:'2026-11-02', saturday:'2026-11-08',
  chemical_week_metrics:{kg_crm}, chemical_consumptions
});
const input = (consumption_liters, calculated_cost, price_per_liter) => ({
  consumption_liters, calculated_cost, price_per_liter, equipment:'tunel'
});

test('converte histórico de mL e usa o lançamento ISO para semanas duplicadas', () => {
  const [historical,recent] = weeklyRows(
    [{week:17,period:'19/04 a 25/04',products:{A:2300,B:500},costTotal:0,crm:90}],
    [entry(45,'ISO',107.472,[input(10,20),input(2,0,3),input(0,null)]),
      entry(45,'LEGACY',100,[input(1,2)])]
  );
  assert.equal(historical.liters,2.8);
  assert.equal(historical.cost,null);
  assert.equal(recent.liters,12);
  assert.equal(recent.cost,26);
  assert.equal(recent.weight,null);
  assert.equal(recent.pendingWeight,107.472);
});

test('valor em falta não vira zero e o custo/kg pondera somente semanas comparáveis', () => {
  const rows = weeklyRows([],[
    entry(45,'ISO',100,[input(5,12),input(4,null)]),
    entry(46,'ISO',200,[input(2,100)]),
    entry(47,'ISO',100,[input(3,300)]),
    entry(48,'ISO',104.975,[input(4,900)])
  ]);
  assert.equal(rows[0].cost,null);
  const total = summary(rows);
  assert.equal(total.cost,1300);
  assert.equal(total.weight,400);
  assert.equal(total.rateWeeks,2);
  assert.equal(total.rate,400/300);
});

test('a receita usa seus apontamentos ISO e separa litros, massa e custo químico', () => {
  const row = {program:'20',date:'2026-11-02',weight:50,costChemical:12,costActual:99,
    chemicalForecast:[{unit:'L',quantity:1},{unit:'kg',quantity:.5}]};
  const rows = recipeWeeks([row,{...row,weight:10},{...row,program:'21',weight:150}], '20');
  assert.equal(rows.length,1);
  assert.equal(rows[0].key,'2026-W45');
  assert.equal(rows[0].liters,2);
  assert.equal(rows[0].kg,1);
  assert.equal(rows[0].cost,24);
  assert.equal(rows[0].weight,60);
  assert.equal(recipeWeeks([{...row,costChemical:null,chemicalForecast:[{unit:null,quantity:null}]}],'20')[0].liters,null);
  assert.deepEqual(recipeWeeks([row],'01'),[]);
});
