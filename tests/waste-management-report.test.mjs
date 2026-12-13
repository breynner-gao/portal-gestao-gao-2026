import test from 'node:test';
import assert from 'node:assert/strict';
import { embedWasteReportPdfs, renderWasteManagementReport, wasteReportDateRange, wasteReportSpending } from '../waste-management-report-v1.mjs';

const event=(date,carrier,cents,weight=10000,status='Lançado')=>({date,carrier,cents,weight,status});
const spending=wasteReportSpending({
  payments:{indcom:[['2026-12-20',78000]],bioreverse:[['2026-12-22',22000]]},
  events:[event('2026-09-01','BIOREVERSE',2000),event('2026-11-02','INDCOM',3000),
    event('2026-11-02','INDCOM',1000),event('2026-11-03','BIOREVERSE',4000),
    event('2026-12-09','INDCOM',5000),event('2026-12-10','BIOREVERSE',3000),
    event('2026-12-11','INDCOM',null),event('2026-12-12','BIOREVERSE',9000,10000,'PDF indisponível'),
    event('2026-12-14','INDCOM',12000)],
  start:'2026-11-15',end:'2026-12-09',runDate:'2026-12-13'
});

test('apura baixas sem triagem e preserva lacunas dos MTRs do mês',()=>{
  assert.equal(spending.paidInScope,100000);
  assert.equal(spending.finance[0].estimate,null);
  assert.equal(spending.estimateInScope,5000);
  assert.equal(spending.currentEstimate,8000);
  assert.equal(spending.currentUnpriced,1);
  assert.equal(spending.currentCutoff,'2026-12-11');
  assert.equal(spending.byPrior,null);
  assert.equal(spending.byCurrent,null);
  assert.equal(spending.quarterReference,300000);
  assert.deepEqual(spending.projection.map(row=>row.month),['2027-01','2027-02','2027-03']);
});

test('projeta fechamento por dias corridos e provisão pelas três últimas competências completas',()=>{
  const model=wasteReportSpending({
    payments:{
      indcom:[['2026-07-20',40000],['2026-08-20',50000],['2026-09-20',60000],['2026-10-20',70000],['2026-11-20',80000]],
      bioreverse:[['2026-07-21',60000],['2026-08-21',60000],['2026-09-21',60000],['2026-10-21',60000]],
    },
    events:[event('2026-11-03','INDCOM',450000),event('2026-11-04','BIOREVERSE',180000),
      event('2026-12-01','INDCOM',160000),event('2026-12-09','BIOREVERSE',50000)],
    start:'2026-12-01',end:'2026-12-09',runDate:'2026-12-13'
  });
  assert.deepEqual(model.basis,['2026-07','2026-08','2026-09']);
  assert.equal(model.paidInBasis,360000);
  assert.equal(model.paidInScope,null);
  assert.equal(model.monthlyReference,120000);
  assert.equal(model.quarterReference,360000);
  assert.equal(model.remaining,22);
  assert.equal(model.byPrior,672000);
  assert.equal(model.byCurrent,723333);
  assert.equal(model.offSchedule,4);
});

test('mantém previsões indisponíveis quando falta base de uma coletora',()=>{
  const model=wasteReportSpending({events:[event('2026-12-02','INDCOM',7000)],
    start:'2026-12-01',end:'2026-12-13',runDate:'2026-12-13'});
  assert.equal(model.paidInScope,null);
  assert.equal(model.projection[0].projected,null);
  assert.equal(model.byCurrent,null);
});

test('incorpora só PDFs verificados, evita baixar o mesmo anexo e mantém os indisponíveis',async()=>{
  const reads=[];
  const doc={path:'coletas/teste.pdf',name:'MTR.pdf'};
  const invalid={path:'coletas/invalido.pdf',name:'Outro.pdf'};
  const missing={path:'coletas/ausente.pdf',name:'Ausente.pdf'};
  const result=await embedWasteReportPdfs([doc,doc,invalid,missing,{path:'foto.jpg'}].map(attachment=>({attachment})),async path=>{
    reads.push(path);
    if(path===missing.path)throw Error('Anexo indisponível');
    return new Blob([path===doc.path?'%PDF-1.7 teste':'arquivo sem assinatura PDF']);
  });
  assert.deepEqual(reads,[doc.path,invalid.path,missing.path]);
  assert.equal(result.get(doc.path).data,btoa('%PDF-1.7 teste'));
  assert.equal(result.get(invalid.path),null);
  assert.equal(result.get(missing.path),null);
  const limited=await embedWasteReportPdfs([{attachment:doc}],async()=>new Blob(['%PDF-1.7 teste']),{maxBytes:5});
  assert.equal(limited.get(doc.path),null);
});

test('gera HTML portátil com valores em centavos, protocolo e documento opcional',()=>{
  const report=renderWasteManagementReport({
    period:'Dezembro <teste>',runDate:'2026-12-13',dates:'01 a 09/12',totals:{mtr:1200,triaged:100000,perKg:.012,target:.015,note:''},
    spending,comparison:[],weekly:[],
    manifests:[{date:'2026-12-09',carrier:'INDCOM',protocol:'123<456',weight:1200,cents:1200,attachment:{path:'um.pdf'}}],
    pdfs:new Map([['um.pdf',{name:'MTR.pdf',data:btoa('%PDF-1.7')}]]),includePdfs:true
  });
  assert.match(report,/Resumo para decisão/);
  assert.match(report,/Como foi calculada a previsão/);
  assert.match(report,/1.000,00/);
  assert.match(report,/3.000,00/);
  assert.match(report,/1,2 centavos\/kg/);
  assert.match(report,/1,5 centavos\/kg/);
  assert.match(report,/123&lt;456/);
  assert.match(report,/download="MTR.pdf" href="data:application\/pdf;base64,/);
  assert.doesNotMatch(report,/auth-token|coletas\/|centavos\/kg.*undefined/);
});

test('recorta datas de forma inclusiva e sinaliza intervalos de coleta que começam antes',()=>{
  const range=wasteReportDateRange('2026-12-01','2026-12-09','2026-12-13');
  const events=['2026-11-30','2026-12-01','2026-12-09','2026-12-10'];
  assert.deepEqual(events.filter(range.includes),['2026-12-01','2026-12-09']);
  assert.equal(range.coversInterval({start:'2026-11-29',date:'2026-12-01'}),false);
  assert.equal(range.coversInterval({start:'2026-12-01',date:'2026-12-09'}),true);
  assert.equal(wasteReportDateRange('2026-12-09','2026-12-09','2026-12-13').includes('2026-12-09'),true);
  assert.throws(()=>wasteReportDateRange('2026-12-09','2026-12-01','2026-12-13'),/data inicial/);
  assert.throws(()=>wasteReportDateRange('2026-02-30','2026-12-01','2026-12-13'),/Informe/);
  assert.throws(()=>wasteReportDateRange('2026-12-09','2026-12-14','2026-12-13'),/hoje/);
});
