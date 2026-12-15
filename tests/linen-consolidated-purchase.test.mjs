import test from 'node:test';
import assert from 'node:assert/strict';
import { aggregatePurchaseRow, consolidatedPurchase, purchaseCsv, purchaseResults } from '../linen-consolidated-purchase-v1.mjs';
import { dimensionByClient, normalizeClientReport } from '../linen-client-dimension-v1.mjs';
import { normalizeRow } from '../linen-risk-rules-v150.mjs';

test('deduz o programado uma vez da maior falta e preserva as duas metas',()=>{
  const result=consolidatedPurchase({daily:5194.08,ideal:8,central:8699,programmed:1000,
    clients:[{atClient:30192,shipment:362,clientIdeal:27169}]});
  assert.deepEqual([result.totalTarget,result.reserveTarget,result.networkGap,result.reserveGap,
    result.gross,result.quantityToBuy],[41553,10389,2662,1690,2662,1662]);
});

test('reproduz 287 pela posição e 482 na projeção do cobertor 3127',()=>{
  const base={daily:108.23,ideal:8,central:35,programmed:0,
    clients:[{atClient:508,shipment:299},{atClient:36,shipment:1}]};
  const position=consolidatedPurchase(base);
  const projection=consolidatedPurchase(base,'projection');
  assert.deepEqual([position.totalTarget,position.reserveTarget,position.networkGap,position.reserveGap,position.quantityToBuy],
    [866,217,287,182,287]);
  assert.deepEqual([projection.shipment,projection.balance,projection.reserveGap,projection.quantityToBuy],[300,-265,482,482]);
  assert.equal(consolidatedPurchase({...base,programmed:100},'projection').quantityToBuy,382);
});

test('a posição independe de envios e a projeção usa somente os recolhimentos informados',()=>{
  const row={daily:100,ideal:8,central:150,programmed:0,clients:[{atClient:650,shipment:50,clientIdeal:500}]};
  assert.equal(consolidatedPurchase(row).quantityToBuy,50);
  assert.equal(consolidatedPurchase(row,'projection').quantityToBuy,100);
  const confirmed={...row,clients:[{atClient:650,shipment:50,confirmedReturn:20}]};
  assert.equal(consolidatedPurchase(confirmed,'projection').quantityToBuy,80);
  const missing={...row,clients:[{atClient:650,shipment:null}]};
  assert.equal(consolidatedPurchase(missing).quantityToBuy,50);
  assert.equal(consolidatedPurchase(missing,'projection').status,'review');
  assert.equal(consolidatedPurchase({...row,programmed:null}).status,'review');
  assert.equal(consolidatedPurchase({...row,daily:0}).status,'review');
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

test('a tela e a exportação distinguem a posição da projeção sem detalhar clientes',()=>{
  const row={product:'10',name:'Peça',programmed:0,central:150,clientStock:650,
    daily:100,ideal:8,stockAtLocations:{},clients:[{atClient:650,shipment:50,clientName:'Hospital A'}]};
  const build=scenario=>[{...row,purchase:consolidatedPurchase(row,scenario)}];
  const position=build('position'), projection=build('projection');
  assert.match(purchaseResults(position,'buy','10',false),/Comprar 50 pç/);
  assert.match(purchaseResults(projection,'buy','10',false),/Compra projetada 100 pç/);
  assert.doesNotMatch(purchaseResults(projection,'buy','10',false),/Hospital A/);
  assert.match(purchaseCsv(position),/"10";"Peça";"50";"0";"";"";"Compra pela posição atual"/);
  assert.match(purchaseCsv(projection,'projection'),/"10";"Peça";"100";"0";"50";"0";"Projeção com movimentações"/);
});

test('a projeção oferece envio quando a posição atual tem saldo a pedir',()=>{
 const row={product:'10',name:'Peça',programmed:0,central:150,clientStock:650,
  daily:100,ideal:8,stockAtLocations:{},clients:[{atClient:650,shipment:50}],canDispatch:true};
 const projection={...row,purchase:consolidatedPurchase(row,'projection'),positionPurchase:consolidatedPurchase(row)};
 assert.match(purchaseResults([projection],'buy','10',false),/data-faction-new-dispatch="10"/);
 assert.doesNotMatch(purchaseResults([{...projection,positionPurchase:{status:'covered'}}],'buy','10',false),/data-faction-new-dispatch/);
});
