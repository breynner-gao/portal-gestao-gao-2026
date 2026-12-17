import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mountFactionPortal} from '../fabric-faction-portal-v1.mjs';
import {buildDispatchChoices,buildMapDispatchChoices,dispatchRecipeOptions,factionDispatchInbox,resolveDispatchSelection,matchingDispatchReferences,dispatchReceiptMarkup} from '../fabric-faction-dispatch-v1.mjs';

test('o Mapa oferece só saldo apurado, com ficha ativa e posição identificada', ()=>{
 const product=(key,extra)=>({key,name:key,recipe:{id:'recipe-'+key},ready:true,toOrder:4,source:{asOf:'2026-12-14'},...extra});
 const rows=buildDispatchChoices(
  [product('A'),product('B',{toOrder:0}),product('C',{recipe:null}),product('D',{ready:false}),product('E',{source:{}})],
  [{source_item_key:'A',order_id:'open',ordered_pieces:5},{source_item_key:'A',order_id:'closed',ordered_pieces:10}],
  [{id:'open',status:'ABERTA'},{id:'closed',status:'CONCLUIDA'}],()=>3
 );
 assert.deepEqual(rows,[{reference:'A',name:'A',max:4,asOf:'2026-12-14',recipe_id:'recipe-A',expected_open:5,planned_price_per_m:3}]);
});

test('ficha pode ser criada na pendência e só libera a referência após cadastro válido',()=>{
 const demand={asOf:'2026-12-15',rows:[{reference:'P',name:'Peça',quantity:12}]};
 const state={canManagePurchases:true,recipes:[],fabric:[{id:'f',active:true}],items:[],orders:[]};
 const pending=()=>buildMapDispatchChoices(demand,state,()=>5)[0];
 assert.deepEqual(dispatchRecipeOptions(pending(),state),[{id:'',label:'Cadastrar ficha técnica'}]);
 state.recipes.push({id:'r',product_reference:'P',active:true,fabric_id:'f',consumption_m_per_piece:0});
 assert.ok(pending().reason);
 assert.equal(dispatchRecipeOptions(pending(),state)[0].id,'r');
 state.recipes[0].consumption_m_per_piece=.8;
 assert.equal(pending().recipe_id,'r');
 assert.deepEqual(dispatchRecipeOptions(pending(),state),[]);
});

test('edição respeita permissão e previsão e reaproveita fichas inativas ou duplicadas',()=>{
 const row={reference:'P',needsRecipe:true};
 const state={canManagePurchases:true,fabric:[{id:'f',name:'Sarja'}],recipes:[{id:'r',product_reference:'P',fabric_id:'f',active:false}]};
 assert.equal(dispatchRecipeOptions(row,state)[0].id,'r');
 assert.match(dispatchRecipeOptions(row,state)[0].label,/inativa/);
 assert.deepEqual(dispatchRecipeOptions(row,{...state,canManagePurchases:false}),[]);
 assert.deepEqual(dispatchRecipeOptions({...row,needsRecipe:false},state),[]);
 state.recipes=[{...state.recipes[0],active:true},{...state.recipes[0],id:'r2',active:true}];
 assert.deepEqual(dispatchRecipeOptions(row,state).map(r=>r.id),['r','r2']);
 const excluded=buildMapDispatchChoices({asOf:'2026-12-15',rows:[{reference:'P',quantity:2}]},
  {...state,items:[],orders:[]},()=>0,()=>false)[0];
 assert.equal(excluded.needsRecipe,false);
 assert.deepEqual(dispatchRecipeOptions(excluded,state),[]);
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

test('admin consulta a organização, com destinatário e aceite administrativo identificado',async()=>{
 const host={isConnected:true,innerHTML:'',querySelectorAll:()=>[]};const calls=[];
 const order={id:'a',number:32,status:'AGUARDANDO',order_status:'PARCIAL',revision:3,name:'Facção A',can_respond:false,can_admin_accept:true,lines:[],events:[]};
 await mountFactionPortal(host,async(name,args)=>{calls.push([name,args]);return name==='fabric_faction_dispatch_list'?[order]:[];},{organization:'org'});
 assert.deepEqual(calls[0],['fabric_faction_dispatch_list',{p_org:'org'}]);
 assert.match(host.innerHTML,/Pedidos da facção · administração/);
 assert.match(host.innerHTML,/Facção A/);assert.match(host.innerHTML,/Versão 3/);
 assert.match(host.innerHTML,/Aguardando novo aceite/);
 assert.match(host.innerHTML,/Registrar aceite administrativo/);
 assert.match(host.innerHTML,/Justificativa do aceite administrativo/);
 assert.doesNotMatch(host.innerHTML,/Receber e aceitar pedido/);
 assert.doesNotMatch(factionDispatchInbox([{...order,can_admin_accept:false}]),/data-faction-respond/);
 assert.doesNotMatch(factionDispatchInbox([{...order,order_status:'CONCLUIDA'}]),/data-faction-respond/);
 const accepted=factionDispatchInbox([{...order,status:'ACEITO',events:[{status:'ACEITO',revision:3,administrative:true,at:'2026-12-17',author:'GAO'}]}]);
 assert.match(accepted,/Pedido 32/);assert.match(accepted,/Aceite administrativo GAO/);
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

test('quantidade pode superar a sugestão sem perder os dados de concorrência da referência',()=>{
 const row={reference:'A',name:'Calça',max:12,expected_open:7,recipe_id:'r',asOf:'2026-12-16'};
 const [selected]=resolveDispatchSelection(['A'],()=> '330',[row]);
 assert.equal(selected.quantity,330);
 assert.equal(selected.max,12);
 assert.equal(selected.expected_open,7);
 assert.equal(selected.recipe_id,'r');
 assert.equal(resolveDispatchSelection(['A'],()=> '100000',[row])[0].quantity,100000);
 for(const value of ['',0,-1,1.5,100001,Infinity,'abc'])assert.throws(()=>resolveDispatchSelection(['A'],()=>value,[row]),/peças inteiras/);
});

test('envio rejeita pendências, repetições, referências removidas e mais de 100 itens',()=>{
 const rows=[{reference:'A'},{reference:'B',reason:'Sem ficha'}];
 assert.throws(()=>resolveDispatchSelection([],()=>1,rows),/1 a 100/);
 assert.throws(()=>resolveDispatchSelection(['A','A'],()=>1,rows),/repetidas/);
 for(const ref of ['B','C'])assert.throws(()=>resolveDispatchSelection([ref],()=>1,rows),/ficha técnica válida/);
 assert.throws(()=>resolveDispatchSelection(Array.from({length:101},(_,i)=>String(i)),()=>1,rows),/1 a 100/);
});

test('busca por referência e peça retorna candidatos para seleção em lote sem confundir a ordem',()=>{
 const rows=[{reference:'A',name:'Calça'},{reference:'B',name:'Camisa'},{reference:'C',name:'Camisa bloqueada',reason:'Sem ficha'}];
 assert.deepEqual(matchingDispatchReferences(rows,' camisa '),['B','C']);
 assert.deepEqual(matchingDispatchReferences(rows,'A'),['A','B','C']);
 assert.deepEqual(matchingDispatchReferences(rows,'C camisa'),['C']);
 assert.deepEqual(matchingDispatchReferences(rows,''),['A','B','C']);
});

test('comprovante distingue sucesso de repetição e escapa destinatário e protocolo',()=>{
 const rows=[{quantity:330},{quantity:20}];
 const receipt=dispatchReceiptMarkup({order_id:'<id>',created:true},rows,'<script>','2026-12-28');
 assert.match(receipt,/Pedido enviado com sucesso!/);
 assert.match(receipt,/2 referências · 350 peças/);
 assert.match(receipt,/28\/12\/2026/);
 assert.match(receipt,/&lt;script&gt;/);
 assert.match(receipt,/&lt;id&gt;/);
 assert.doesNotMatch(receipt,/<script>|<id>/);
 const retry=dispatchReceiptMarkup({order_id:'id',created:false},rows,'faccao@example.invalid','2026-12-28');
 assert.match(retry,/Pedido já confirmado/);
 assert.match(retry,/nenhum pedido duplicado/);
 const confirmed=dispatchReceiptMarkup({order_id:'id',created:true,piece_count:351,item_count:2},rows,'faccao@example.invalid','2026-12-28');
 assert.match(confirmed,/2 referências · 351 peças/);
});
