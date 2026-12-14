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

test('preenche os três custos com MTRs quando não há baixas e prefere pagamento confirmado', async () => {
  const {operatingMetrics}=await import('../waste-audit-panel-v1.mjs');
  const rows=[{d:'2026-11-05',crm_triage:[0,41145079]}];
  const live=[{date:'2026-11-05',carrier:'INDCOM',cents:441167},{date:'2026-11-06',carrier:'BIOREVERSE',cents:189397}];
  const metrics=operatingMetrics(rows,null,false,live);
  assert.deepEqual(metrics.companies.map(company=>company.cost.toFixed(4)),['0.0107','0.0046']);
  assert.equal(metrics.totalCost.toFixed(4),'0.0153');
  assert.equal(metrics.totalPaid,null);
  assert.equal(metrics.totalEstimated,true);
  const paid=operatingMetrics(rows,{indcom:[['2026-12-01',520366]]},false,live);
  assert.equal(paid.companies[0].amount,520366);
  assert.equal(paid.companies[0].estimated,false);
  assert.equal(paid.totalAmount,709763);
});

test('SE​MAD inclui lançados no histórico sem duplicar protocolos da exportação', async () => {
  const {mergeSemadMtrs}=await import('../waste-audit-panel-v1.mjs');
  const date='2026-11-05';
  const rows=[{d:date,v:[0,0,0,36260,null]}];
  const semand=[[date,'002611006703','INDCOM','Grupo A','Salvo',null,36260,null]];
  const launched=[{date,carrier:'INDCOM',protocol:'2611006703',system:'SEMAD',weight:362.6},
    {date,carrier:'BIOREVERSE',protocol:'2611006704',system:'SEMAD',weight:100},
    {date,carrier:'INDCOM',protocol:'2611006705',system:'SINIR',weight:90}];
  const merged=mergeSemadMtrs(rows,semand,launched);
  assert.equal(merged.added.length,1);
  assert.equal(merged.rows[0].v[3],36260);
  assert.equal(merged.rows[0].v[4],10000);
});

test('estima as semanas mesmo quando o CRM ainda não forneceu os pesos', async () => {
  const {weeklyMtrCosts}=await import('../waste-audit-panel-v1.mjs');
  const live=[
    {date:'2026-12-01',carrier:'INDCOM',cents:68387},
    {date:'2026-12-04',carrier:'BIOREVERSE',cents:11985},
    {date:'2026-12-08',carrier:'INDCOM',cents:100127},
    {date:'2026-12-09',carrier:'BIOREVERSE',cents:18394}
  ];
  const weekFor=day=>day<'2026-12-07'?'2026-S49':'2026-S50';
  const rows=[{d:'2026-12-01',w:'2026-S49'},{d:'2026-12-08',w:'2026-S50',crm_triage:[0,1000000]}];
  const result=weeklyMtrCosts(rows,live,weekFor);
  assert.deepEqual(result.map(row=>row.total),[80372,118521]);
  assert.deepEqual(result.map(row=>row.perKg),[null,null]);
  assert.equal(weeklyMtrCosts([...rows,{d:'2026-12-09',w:'2026-S50',crm_triage:[0,1000000]}],live,weekFor)[1].perKg,118521/2000000);
  assert.equal(weeklyMtrCosts(rows,live.slice(2),weekFor)[0].total,null);
});

test('exibe o peso parcial em kg nas barras quando falta denominador do CRM', async () => {
  const {formatBarLabel}=await import('../waste-audit-chart-v1.mjs');
  assert.equal(formatBarLabel(77300,0),'773 kg');
  assert.equal(formatBarLabel(27190,null),'271,9 kg');
  assert.equal(formatBarLabel(104490,undefined),'1.044,9 kg');
  assert.match(formatBarLabel(36260,2000000),/^1,81/);
  assert.equal(formatBarLabel(null,0),'—');
});

test('exibe custo por kg triado em centavos do real, com meta e casas decimais locais',async()=>{
  const {formatWasteCostCents,formatWasteCostBRL}=await import('../waste-audit-chart-v1.mjs');
  assert.equal(formatWasteCostCents(.012),'1,2 centavos/kg');
  assert.equal(formatWasteCostCents(.015),'1,5 centavos/kg');
  assert.equal(formatWasteCostCents(.0139),'1,39 centavos/kg');
  assert.equal(formatWasteCostCents(.0026),'0,26 centavos/kg');
  assert.equal(formatWasteCostCents(.01),'1 centavo/kg');
  assert.equal(formatWasteCostCents(null),'Sem base');
  assert.equal(formatWasteCostCents(0),'0 centavos/kg');
  assert.equal(formatWasteCostBRL(2.18),'R$ 2,1800/kg');
});

test('linha mensal preserva competência, prioriza baixas e separa outubro documental de dezembro parcial', async () => {
  const {monthlyWasteTriageCost}=await import('../waste-audit-panel-v1.mjs');
  const rows=[
    {d:'2026-01-05',crm_triage:[null,47180478]},
    {d:'2026-10-15',crm_triage:[null,45802834]},
    {d:'2026-12-10',crm_triage:[null,15878834]},
    {d:'2026-12-11',crm_triage:[null,610220]}
  ];
  const mtrs=[
    {date:'2026-12-10',carrier:'INDCOM',cents:168514},
    {date:'2026-12-10',carrier:'BIOREVERSE',cents:46223},
    {date:'2026-12-11',carrier:'INDCOM',cents:99999}
  ];
  const payments={indcom:[['2026-02-18',572281]]};
  const titles=[['2026-11-17',101269]];
  const january=monthlyWasteTriageCost('2026-01',rows,mtrs,payments,titles,'2026-12-11');
  assert.equal(january.perKg,572281/47180478);
  assert.deepEqual(january.missing,['Bioreverse']);
  const october=monthlyWasteTriageCost('2026-10',rows,mtrs,payments,titles);
  assert.equal(october.total,592234);
  assert.equal(october.perKg,592234/45802834);
  assert.equal(october.sources[0].evidence,'indcomInvoice');
  const december=monthlyWasteTriageCost('2026-12',rows,mtrs,payments,titles,'2026-12-11');
  assert.equal(december.total,214737);
  assert.equal(december.perKg,214737/15878834);
  assert.equal(december.dayLimit,'2026-12-11');
});
