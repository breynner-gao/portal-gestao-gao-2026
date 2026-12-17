import test from 'node:test';import assert from 'node:assert/strict';
import {sewingReceiptSummary} from '../fabric-sewing-receipt-v1.mjs';
import {createFactionWorkflow} from '../fabric-faction-workflow-v1.mjs';

function page(records,documents=[]){
 const state={orders:[{id:'os',order_number:8,status:'ABERTA'}],items:[{id:'item',order_id:'os',product_name:'Camisa M',ordered_pieces:80}],cuts:[{id:'cut',order_item_id:'item',produced_pieces:80}],cutPlans:[{id:'plan',group_id:'group',cut_id:'cut',order_item_id:'item',sewing_due_set:true,sewing_due_on:'2026-12-08'}],returns:records.map(x=>({cut_batch_id:'cut',order_item_id:'item',...x})),deliveryDocuments:documents,fabric:[],lots:[],moves:[],purchaseItems:[],purchaseOrders:[]};
 let onClick;const el={querySelector:()=>null,querySelectorAll:()=>[],addEventListener:(_t,fn)=>onClick=fn};
 const wf=createFactionWorkflow({state,esc:x=>String(x??''),n:x=>Number(x)||0,br:String,liveBalances:()=>[],orderStats:()=>({accepted:records.reduce((n,x)=>n+(x.accepted_pieces||0),0),rejected:records.reduce((n,x)=>n+(x.rejected_pieces||0),0)}),render(){}});
 wf.bind({querySelector:q=>q==='.fw-faction-page'?el:null});onClick({target:{closest:()=>({dataset:{fwFactionStage:'sewing'}})}});return wf.view();
}
test('lote encerrado usa data efetiva do documento, não a previsão nem a data de gravação',()=>{
 const html=page([{accepted_pieces:80,returned_at:'2026-12-10T03:00:00Z',delivery_document_id:'doc'}],[{id:'doc',delivered_on:'2026-12-09',cut_group_id:'group',filename:'NF.pdf'}]);
 const row=html.match(/<tr data-sewing-state="received">[\s\S]*?<\/tr>/)[0];
 assert.match(row,/Recebido na GAO/);assert.match(row,/09\/12\/2026/);assert.doesNotMatch(row,/08\/12\/2026|10\/12\/2026|data-sewing-due|group-delivery|Registrar recebimento/);assert.match(row,/Ver comprovante/);
});
test('parcial preserva previsão e permite receber apenas saldo; último recebimento tem data própria',()=>{
 const html=page([{accepted_pieces:20,returned_at:'2026-12-09T03:00:00Z'}]);
 const row=html.match(/<tr data-sewing-state="partial">[\s\S]*?<\/tr>/)[0];assert.match(row,/Recebimento parcial/);assert.match(row,/fw-sewing-pending">60/);assert.match(row,/value="2026-12-08"/);assert.match(row,/Último recebimento[\s\S]*09\/12\/2026/);assert.match(row,/Registrar recebimento/);
});
test('rejeição encerrada fica vermelha e não abre novo registro; não inventa data ausente',()=>{
 const html=page([{accepted_pieces:70,rejected_pieces:10}]);const row=html.match(/<tr data-sewing-state="divergence">[\s\S]*?<\/tr>/)[0];assert.match(row,/Recebido com divergência/);assert.match(row,/Data efetiva não informada/);assert.doesNotMatch(row,/group-delivery|data-sewing-due|08\/12\/2026/);assert.match(row,/Ver recebimentos/);
});
test('última data de múltiplos recebimentos independe da ordem dos registros e ignora lançamento sem peças',()=>{
 const s=sewingReceiptSummary({sent:80,records:[{accepted_pieces:40,delivery_document_id:'new'},{accepted_pieces:40,delivery_document_id:'old'},{accepted_pieces:0,returned_at:'2030-01-01'}],documents:[{id:'new',delivered_on:'2026-12-10'},{id:'old',delivered_on:'2026-12-09'}]});assert.equal(s.receivedOn,'2026-12-10');assert.equal(s.receiptIds.at(-1),'new');assert.equal(s.pending,0);
});
test('sem recebimento permanece em costura e lote vazio não vira recebimento concluído',()=>{
 assert.equal(sewingReceiptSummary({sent:80}).code,'sewing');assert.equal(sewingReceiptSummary({sent:0}).code,'empty');assert.equal(sewingReceiptSummary({sent:80,records:[{accepted_pieces:20,rejected_pieces:1}]}).code,'divergence');
});
