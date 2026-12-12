import test from 'node:test';
import assert from 'node:assert/strict';
import { aggregatePurchaseRow, consolidatedPurchase, purchaseCsv } from '../linen-consolidated-purchase-v1.mjs';
import { dimensionByClient, normalizeClientReport } from '../linen-client-dimension-v1.mjs';
import { normalizeRow } from '../linen-risk-rules-v150.mjs';

test('deduz o programado uma vez da maior falta e preserva as duas metas',()=>{
  const result=consolidatedPurchase({daily:5194.08,ideal:8,central:8699,programmed:1000,
    clients:[{atClient:30192,shipment:362,clientIdeal:27169}]});
  assert.deepEqual([result.totalTarget,result.reserveTarget,result.networkGap,result.reserveGap,
    result.gross,result.quantityToBuy],[41553,10389,2662,2052,2662,1662]);
});

test('separa a compra mínima, a dependência de recolhimento e a ausência de programado',()=>{
  const base={daily:100,ideal:8,central:150,programmed:0,
    clients:[{atClient:650,shipment:50,clientIdeal:550}]};
  const pending=consolidatedPurchase(base);
  assert.equal(pending.status,'return');
  assert.equal(pending.quantity,100);
  const required=consolidatedPurchase({...base,ideal:9});
  assert.equal(required.status,'buy');
  assert.equal(required.quantityToBuy,100);
  const partial=consolidatedPurchase({...base,clients:[{...base.clients[0],confirmedReturn:50}]});
  assert.equal(partial.potential,50);
  assert.equal(partial.quantity,50);
  assert.equal(consolidatedPurchase({...base,programmed:null}).status,'review');
  assert.equal(consolidatedPurchase({...base,clients:[{...base.clients[0],shipment:null}]}).status,'review');
  assert.equal(consolidatedPurchase({...base,central:25}).status,'review');
});

test('consolida clientes dedicados e pool e conta estoque de cada local uma única vez',()=>{
  const base={produto_id:'10',produto_nome:'Peça',estoque_cliente:40,estoque_ideal:45,sugestao_envio:5,
    media_diaria:10,area_critica:60,mercado:0,deposito_gao:0,relave_geral:0,qualidade:0,desengoma_gao:0,costura:100};
  const rows=normalizeClientReport(['10','19','60'].map(cliente_id=>({...base,cliente_id,cliente_nome:cliente_id})));
  const [row,...extra]=dimensionByClient(rows,new Map([['ID:10',9]]),true);
  assert.equal(extra.length,0);
  assert.deepEqual([row.daily,row.clientStock,row.central,row.sewing,row.ideal],[30,120,60,100,9]);
  assert.equal(consolidatedPurchase({...row,programmed:0}).quantityToBuy,90);
  rows[0].stock.area=70;
  assert.equal(consolidatedPurchase({...dimensionByClient(rows,new Map(),true)[0],programmed:0}).status,'review');
});

test('preserva saldo ausente na reabertura de um relatório consolidado',()=>{
  const fields={produto_id:'10',produto_nome:'Peça',estoque_cliente:'40',estoque_ideal:'45',sugestao_envio:'0',
    media_diaria:'1,20',area_critica:'60',mercado:'0',depósito_gao:'0',relave_geral:'0',qualidade:'0',desengoma_gao:'',costura:'100'};
  const missing=aggregatePurchaseRow(normalizeRow(normalizeRow(fields)));
  assert.equal(missing.central,null);
  const complete=aggregatePurchaseRow(normalizeRow(normalizeRow({...fields,desengoma_gao:'0'})));
  assert.equal(complete.central,60);
  assert.equal(complete.clients[0].shipment,0);
  assert.equal(complete.daily,1.2);
});

test('exporta somente a compra mínima, com a parcela dependente de recolhimento em outra coluna',()=>{
  const csv=purchaseCsv([
    {product:'10',name:'Peça',programmed:5,purchase:{status:'buy',quantityToBuy:10,quantity:15}},
    {product:'20',name:'Pendente',purchase:{status:'review'}}
  ]);
  assert.match(csv,/"10";"Peça";"10";"5";"5"/);
  assert.doesNotMatch(csv,/Pendente/);
});
