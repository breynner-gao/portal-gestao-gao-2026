import test from 'node:test';
import assert from 'node:assert/strict';
import '../waste-mtr-value-v1.js';
import {includeLiveMtrDocuments,panelRowsWithIndcomDocuments} from '../waste-audit-panel-v1.mjs';
const {estimate,records} = globalThis.GAO_WASTE_MTR_VALUE;
const launched = {id:'a',date:'2026-12-09',company:'BIOREVERSE',environmentProtocol:'2612012612',
  environmentStatus:'LANCADO',billingStatus:'PENDENTE',manifestKg:'108,2',contractedPrice:'0',billedValue:'0'};

test('MTR lançado entra pelo peso declarado e pela tarifa mesmo com nota pendente', () => {
  assert.deepEqual(estimate(launched),{carrier:'BIOREVERSE',protocol:'2612012612',weight:108.2,rate:1.70,valid:true,cents:18394});
  assert.equal(estimate({...launched,contractedPrice:'2,00'}).cents,21640);
  assert.equal(estimate({...launched,environmentStatus:'DIVERGENTE'}).valid,false);
  assert.equal(estimate({...launched,date:'2026-10-31'}).rate,null);
  assert.equal(estimate({...launched,manifestKg:'0'}).cents,0);
});

test('pesos novos entram nos documentos do painel e não repetem o arquivo histórico', () => {
  const newInd = {...launched,id:'b',company:'INDCOM',environmentProtocol:'b',manifestKg:313.70};
  const live = records({entries:[launched,{...launched,id:'dup'},newInd,{...newInd,id:'removed',environmentProtocol:'deleted'}],
    deleted:['removed']});
  assert.equal(live.length,2);
  const archive = {cutoff:'2026-11-27',indicom:[['2026-11-26','2026-S48','historic',null,11860]],bioreverse:[]};
  const extended = includeLiveMtrDocuments(archive,[...live,{...live[1],date:'2026-11-26'}],()=> '2026-S50');
  assert.equal(extended.indicom.length,2);
  assert.equal(extended.bioreverse.length,1);
  assert.equal(panelRowsWithIndcomDocuments([],extended).find(row=>row.d==='2026-12-09').v[6],31370);
  assert.equal(archive.indicom.length,1);
});

test('protocolo SEMAD salvo fica lançado automaticamente, preservando divergências', () => {
  const {environmentalStatus}=globalThis.GAO_WASTE_MTR_VALUE;
  const mtr={...launched,environmentSystem:'SEMAD',environmentStatus:'NAO_LANCADO'};
  assert.equal(environmentalStatus(mtr),'LANCADO');
  assert.equal(estimate(mtr).valid,true);
  assert.equal(environmentalStatus({...mtr,environmentStatus:'DIVERGENTE'}),'DIVERGENTE');
  assert.equal(environmentalStatus({...mtr,environmentSystem:'SINIR'}),'NAO_LANCADO');
});
