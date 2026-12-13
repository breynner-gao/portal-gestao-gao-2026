import test from 'node:test';
import assert from 'node:assert/strict';
import { aggregatePurchaseRow, collectionCsv, consolidatedPurchase, purchaseCsv, purchaseResults } from '../linen-consolidated-purchase-v1.mjs';
import { dimensionByClient, normalizeClientReport } from '../linen-client-dimension-v1.mjs';
import { normalizeRow } from '../linen-risk-rules-v150.mjs';

test('deduz o programado uma vez da maior falta e preserva as duas metas',()=>{
  const result=consolidatedPurchase({daily:5194.08,ideal:8,central:8699,programmed:1000,
    clients:[{atClient:30192,shipment:362,clientIdeal:27169}]});
  assert.deepEqual([result.totalTarget,result.reserveTarget,result.networkGap,result.reserveGap,
    result.gross,result.quantityToBuy],[41553,10389,2662,2052,2662,1662]);
});

test('simula compra sem retirada e recolhe somente o necessário na outra visão',()=>{
  const base={daily:100,ideal:8,central:150,programmed:0,
    clients:[{atClient:650,shipment:50,clientIdeal:500,clientName:'Hospital A',confirmedReturn:25}]};
  const purchase=consolidatedPurchase(base,'without');
  assert.deepEqual([purchase.status,purchase.quantityToBuy,purchase.collect],['buy',100,0]);
  const collection=consolidatedPurchase(base,'with');
  assert.deepEqual([collection.status,collection.quantityToBuy,collection.collect],['return',0,100]);
  assert.deepEqual(collection.pickList.map(row=>[row.clientName,row.quantity,row.status]),
    [['Hospital A',25,'Confirmado, aguardando entrada'],['Hospital A',75,'A combinar']]);
  const withProgrammed=consolidatedPurchase({...base,programmed:40},'with');
  assert.equal(withProgrammed.collect,60);
  assert.equal(consolidatedPurchase({...base,programmed:null}).status,'review');
  assert.equal(consolidatedPurchase({...base,clients:[{...base.clients[0],shipment:null}]}).status,'review');
  assert.equal(consolidatedPurchase({...base,central:25}).status,'review');
});

test('só exige o ideal no cliente para o cenário que conta recolhimento',()=>{
  const base={daily:100,ideal:8,central:150,programmed:0,
    clients:[{atClient:650,shipment:50,clientIdeal:null}]};
  assert.equal(consolidatedPurchase(base,'without').quantityToBuy,100);
  assert.equal(consolidatedPurchase(base,'with').status,'review');
});

test('prioriza clientes com maior excedente e mantém a falta total como piso da compra',()=>{
  const base={daily:100,ideal:8.5,central:150,programmed:0,
    clients:[{client:'1',clientName:'Hospital A',atClient:300,shipment:25,clientIdeal:280},
      {client:'2',clientName:'Hospital B',atClient:350,shipment:25,clientIdeal:250}]};
  const result=consolidatedPurchase(base,'with');
  assert.deepEqual([result.quantityToBuy,result.collect,result.networkGap],[50,50,50]);
  assert.deepEqual(result.pickList.map(item=>[item.clientName,item.quantity]),[['Hospital B',50]]);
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

test('a tela e os dois CSVs seguem o cenário selecionado',()=>{
  const row={product:'10',name:'Peça',programmed:0,central:150,clientStock:650,
    daily:100,ideal:8.5,stockAtLocations:{},
    clients:[{atClient:650,shipment:50,clientIdeal:550,clientName:'Hospital A'}]};
  const build=scenario=>[{...row,purchase:consolidatedPurchase(row,scenario)}];
  const noCollection=build('without'), collection=build('with');
  assert.match(purchaseResults(noCollection,'buy','10',false),/Comprar 100 pç/);
  assert.doesNotMatch(purchaseResults(noCollection,'buy','10',false),/Onde buscar/);
  assert.match(purchaseResults(collection,'buy','10',false),/Comprar 50 pç/);
  assert.match(purchaseResults(collection,'buy','10',false),/Onde buscar[^]*Hospital A/);
  assert.match(purchaseCsv(noCollection,'without'),/"10";"Peça";"100";"0";"0";"Comprar sem recolher"/);
  assert.match(purchaseCsv(collection,'with'),/"10";"Peça";"50";"0";"50";"Comprar com recolhimento"/);
  assert.match(collectionCsv(collection),/"Hospital A";"10";"Peça";"50";"A combinar"/);
  assert.doesNotMatch(collectionCsv(noCollection),/Hospital A/);
});
