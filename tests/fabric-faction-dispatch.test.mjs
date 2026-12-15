import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mountFactionPortal} from '../fabric-faction-portal-v1.mjs';
import {buildDispatchChoices,buildMapDispatchChoices,factionDispatchInbox} from '../fabric-faction-dispatch-v1.mjs';

test('o Mapa oferece só saldo apurado, com ficha ativa e posição identificada', ()=>{
 const product=(key,extra)=>({key,name:key,recipe:{id:'recipe-'+key},ready:true,toOrder:4,source:{asOf:'2026-12-14'},...extra});
 const rows=buildDispatchChoices(
  [product('A'),product('B',{toOrder:0}),product('C',{recipe:null}),product('D',{ready:false}),product('E',{source:{}})],
  [{source_item_key:'A',order_id:'open',ordered_pieces:5},{source_item_key:'A',order_id:'closed',ordered_pieces:10}],
  [{id:'open',status:'ABERTA'},{id:'closed',status:'CONCLUIDA'}],()=>3
 );
 assert.deepEqual(rows,[{reference:'A',name:'A',max:4,asOf:'2026-12-14',recipe_id:'recipe-A',expected_open:5,planned_price_per_m:3}]);
});

test('botões da facção aparecem para pedidos aguardando aceite e conteúdo é escapado', ()=>{
 const row={id:'abc',number:4,due_on:'2027-01-02',status:'AGUARDANDO',order_status:'ABERTA',events:[],
  lines:[{reference:'A',name:'<b>Lençol</b>',quantity:7,delivered:0}]};
 const waiting=factionDispatchInbox([row]);
 assert.match(waiting,/Receber e aceitar pedido/);
 assert.match(waiting,/Solicitar ajuste/);
 assert.match(waiting,/&lt;b&gt;Lençol&lt;\/b&gt;/);
 for(const status of ['ACEITO','AJUSTE','CANCELADO'])
  assert.doesNotMatch(factionDispatchInbox([{...row,status}]),/Receber e aceitar pedido/);
 assert.doesNotMatch(factionDispatchInbox([{...row,order_status:'CANCELADA'}]),/Receber e aceitar pedido/);
});

test('pedidos para aceite continuam visíveis quando a consulta operacional falha', async ()=>{
 const host={isConnected:true,innerHTML:'',querySelectorAll:()=>[]};
 const order={id:'abc',number:4,status:'AGUARDANDO',order_status:'ABERTA',events:[],lines:[]};
 await mountFactionPortal(host,async name=>{
  if(name==='fabric_faction_dispatch_list')return [order];
  throw Error('Falha operacional');
 });
 assert.match(host.innerHTML,/Receber e aceitar pedido/);
 assert.match(host.innerHTML,/ordens de produção estão indisponíveis/);
});

test('lista de envio reproduz todas as necessidades do cenário e explica as pendências', ()=>{
 const demand={asOf:'2026-12-09',scenario:'projection',rows:[
  {reference:'2596',name:'Calça',quantity:156},{reference:'2582',name:'Toalha',quantity:602},
  {reference:'3127',name:'Cobertor',quantity:482}]};
 const recipe={id:'ficha',product_reference:'2596',active:true,consumption_m_per_piece:.5,fabric_id:'tecido'};
 const state={recipes:[recipe],fabric:[{id:'tecido',active:true}],items:[],orders:[]};
 const [pants,towel,blanket]=buildMapDispatchChoices(demand,state,()=>20);
 assert.equal(pants.max,156);
 assert.equal(pants.recipe_id,'ficha');
 assert.equal(towel.max,602);
 assert.match(towel.reason,/Ficha técnica/);
 assert.equal(blanket.max,482);
 assert.match(blanket.reason,/Ficha técnica/);
 assert.equal(buildMapDispatchChoices(demand,{...state,recipes:[recipe,{...recipe,id:'outra'}]},()=>20)[0].reason,
  'Mais de uma ficha técnica ativa. Confira a ficha.');
});
