import test from 'node:test';
import assert from 'node:assert/strict';
import { embedWasteReportPdfs, renderWasteManagementReport, wasteReportDateRange, wasteReportForecast } from '../waste-management-report-v1.mjs';

test('projeta três meses usando as últimas competências com baixa das duas coletoras',()=>{
  const forecast=wasteReportForecast({
    indcom:[['2026-08-01',300],['2026-09-01',600],['2026-10-01',900],['2026-11-01',8000]],
    bioreverse:[['2026-08-01',200],['2026-09-01',300],['2026-10-01',400]]
  },'2026-12-13');
  assert.deepEqual(forecast,{basis:['2026-07','2026-08','2026-09'],
    period:['2027-01','2027-02','2027-03'],average:[600,300],total:900});
  assert.equal(wasteReportForecast({indcom:[['2026-08-01',100]]},'2026-12-13').total,null);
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
    finance:[],forecast:{basis:[],period:[],average:[null,null],total:null},comparison:[],weekly:[],
    manifests:[{date:'2026-12-09',carrier:'INDCOM',protocol:'123<456',weight:1200,cents:1200,attachment:{path:'um.pdf'}}],
    pdfs:new Map([['um.pdf',{name:'MTR.pdf',data:btoa('%PDF-1.7')}]]),includePdfs:true
  });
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
