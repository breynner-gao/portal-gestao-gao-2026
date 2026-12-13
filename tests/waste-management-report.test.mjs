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

test('apura baixas mesmo sem peso CRM e separa MTRs do recorte das coletas futuras',()=>{
  assert.equal(spending.paidInScope,100000);
  assert.equal(spending.finance[0].month,'2026-11');
  assert.equal(spending.finance[0].estimate,null);
  assert.equal(spending.estimateInScope,5000);
  assert.equal(spending.currentEstimate,8000);
  assert.equal(spending.currentUnpriced,1);
  assert.equal(spending.currentCutoff,'2026-12-11');
  assert.equal(spending.profiles[0].count,1);
  assert.equal(spending.profiles[1].count,2);
  assert.deepEqual(spending.projection[0],{month:'2026-12',byCompany:[
    {count:8,cents:32000,weight:160000},{count:8,cents:24000,weight:80000}],count:16,projected:56000,projectedWeight:240000});
  assert.equal(spending.currentClosing,64000);
  assert.deepEqual(spending.projection.map(row=>row.month),['2026-12','2027-01','2027-02','2027-03']);
});

test('mantém projeção indisponível quando falta histórico de uma coletora',()=>{
  const model=wasteReportSpending({events:[event('2026-11-02','INDCOM',7000)],
    start:'2026-12-01',end:'2026-12-13',runDate:'2026-12-13'});
  assert.equal(model.paidInScope,null);
  assert.equal(model.projection[0].projected,null);
  assert.equal(model.currentClosing,null);
  assert.equal(model.projection[0].byCompany[0].cents,56000);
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
  assert.match(report,/Gasto e previsão de coletas/);
  assert.match(report,/Coletas futuras/);
  assert.match(report,/1.000,00/);
  assert.match(report,/560,00/);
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
