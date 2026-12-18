import {invoicePaymentKey,localDay} from '../textile-cost-rules-v1.mjs';
import {createTextileCostDashboard} from '../textile-cost-dashboard-v1.mjs';
import {createFactionWorkflow} from '../fabric-faction-workflow-v1.mjs';
import {createFactionDesk} from '../fabric-faction-portal-v1.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {purchaseReportStatuses,formatPurchasePaymentDays,renderPurchaseReport,purchaseReportSuppliers} from '../fabric-purchase-report-v1.mjs';
import {readFile} from 'node:fs/promises';
import * as linenRules from '../linen-risk-rules-v150.mjs';
import * as rules from '../fabric-workflow-rules-v1.mjs';
import * as standards from '../fabric-standard-rules-v1.mjs';
import {createFabricWorkbookImport} from '../fabric-workbook-import-v1.mjs';
const source=await readFile(new URL('../fabric-workflow-ui-v1.js',import.meta.url),'utf8');
function harness(){
 const calls=[];const context={bindGaoDispatch(){},invoicePaymentKey,localDay,createTextileCostDashboard,purchaseReportStatuses,formatPurchasePaymentDays,purchaseReportSuppliers,...linenRules,...rules,...standards,createFactionWorkflow,createFactionDesk,createFabricWorkbookImport,createBuyingController:()=>({view:()=>'',restore(){}}),console,Event:class{},crypto:{randomUUID:()=> 'test-key'},window:{GAO_LINEN_NEED_SNAPSHOT:[],dispatchEvent(){}},document:{createElement:()=>({textContent:''}),head:{appendChild(){}},addEventListener(){},querySelector:()=>null,documentElement:{}},MutationObserver:class{observe(){}},setInterval(){},FormData:class{constructor(form){this.form=form}entries(){return Object.entries(this.form.values)}},fetch:async(url,options)=>{calls.push({url,body:options.body?JSON.parse(options.body):null});return{ok:true,text:async()=> '[]'}}};
 vm.createContext(context);vm.runInContext(source.replace(/^(?:import[^\n]+\n)+/,'').replace(/\}\)\(\);\s*$/,'window.test={lotRemovalState,lotActions,changeLotAvailability,state,submit,forecastProductMatrix,orderStats,trackingView,createOrder,catalogModelValues,catalogAction,catalogManagementView,stockPanelGroup,stockLotsView,purchaseOrderView,purchaseOrderBody,purchaseSupplierBody,qualityView,purchaseCreateForm,demandDrafts,demandQuantity,demandRequestedPieces,materialPurchasePlan,materialCoverageView,physicalFactionMeters,materialLinkInfo,trackingReconciled,reconciliationLine,reconciliationStockPlan,recipeSourceChoices,recipeCostValues,applyRecipeCost,internalFabricOptions,planningFabrics,standardsManagementView,recipeView};})();'),context);
 context.window.test.state.org='org';context.window.test.state.session={access_token:'session',user:{id:'user'}};return{...context.window.test,calls,document:context.document,window:context.window};
}
test('envio de lote calcula prazo de 21 dias e envia dados para persistência',async()=>{const h=harness();await h.submit({dataset:{fwForm:'dispatch'},values:{id:'cut',sent_date:'2026-11-09',expected_date:'',supplier_id:'supplier',notes:''}});assert.equal(h.calls[0].body.expected_date,'2026-11-30');assert.equal(h.calls[0].body.sent_date,'2026-11-09');assert.equal(h.calls[0].body.supplier_id,'supplier');});
test('mudança do prazo exige justificativa antes de gravar',async()=>{const h=harness();await assert.rejects(h.submit({dataset:{fwForm:'dispatch'},values:{id:'cut',sent_date:'2026-11-09',expected_date:'2026-12-01',supplier_id:'supplier',notes:''}}),/Justifique/);assert.equal(h.calls.length,0);});
test('corte preserva metros decimais e calcula perda pelas peças cortadas',async()=>{const h=harness();await h.submit({dataset:{fwForm:'cut'},values:{order_item_id:'item',lot_id:'lot',consumed_m:'1.234',produced_pieces:'1'}});assert.equal(h.calls[0].body.p_consumed_m,1.234);h.state.cuts=[{order_item_id:'item',produced_pieces:9}];h.state.moves=[{order_item_id:'item',movement_type:'ENVIO_FACCAO',quantity_m:10,unit_cost_per_m:15}];assert.equal(h.orderStats({id:'item',consumption_m_per_piece:1,ordered_pieces:10}).loss,1);});
test('importação mantém itens iguais em linhas distintas e não confirma pendente pela coluna entrega',async()=>{const h=harness();h.state.tracking=[{id:'a',source_item:'211',source_row:201,product_name:'Campo',quantity:10,delivered:0,delivery_status:'PENDENTE'},{id:'b',source_item:'211',source_row:210,product_name:'Campo',quantity:10,delivered:0,delivery_status:'PENDENTE'}];const html=h.trackingView();assert.match(html,/linha 201/);assert.match(html,/linha 210/);await h.submit({dataset:{fwForm:'tracking'},values:{id:'a',delivery_status:'PENDENTE',cut_status:'CONCLUIDO',delivered:'0'}});assert.equal(h.calls[0].body.delivered,0);});

test('criar OS envia ao banco a necessidade antes de descontar OS abertas, evitando desconto duplicado',async()=>{const h=harness();h.window.GAO_LINEN_NEED_SNAPSHOT=[{produtoId:'P1',produtoNome:'Peça',pedidoReal:50,needWithoutTracking:70,coverageReady:true}];h.document.querySelectorAll=()=>[{dataset:{fwDemand:'P1'}}];h.state.recipes=[{id:'r1',active:true,product_reference:'P1',fabric_id:'f1'}];await h.createOrder();assert.equal(h.calls[0].body.p_lines[0].requested_pieces,70);});

test('modelo copia somente dados técnicos, sem cor, qualidade ou homologação',()=>{const h=harness();const values=h.catalogModelValues({code:'T1',name:'Sarja',composition:'Algodão',width_m:1.5,color:'Verde',color_reference:'A1',quality_code:'1',homologated:true});assert.equal(values.width_m,1.5);for(const key of ['color','color_reference','quality_code','homologated'])assert.equal(key in values,false);});
test('excluir bloqueia tecido vinculado antes de enviar ao banco',async()=>{const h=harness();h.state.fabric=[{id:'f1'}];h.state.lots=[{fabric_id:'f1'}];await assert.rejects(h.catalogAction('delete','f1'),/Inativar/);assert.equal(h.calls.length,0);});
test('inativação preserva cadastro e restringe gravação à organização',async()=>{const h=harness();h.state.fabric=[{id:'f1',active:true}];await h.catalogAction('toggle','f1');assert.equal(h.calls[0].body.active,false);assert.match(h.calls[0].url,/organization_id=eq.org/);});
test('lista mostra editar, duplicar, inativar e excluir sem abrir formulário',()=>{const h=harness();h.state.fabric=[{id:'f1',code:'T1',name:'Sarja',active:true}];const html=h.catalogManagementView();for(const action of ['edit','copy','toggle','delete'])assert.ok(html.indexOf('data-fw-catalog-action="'+action+'"')<html.indexOf('<details'));});

test('estoque, pedidos, recebimento e lotes pertencem a telas distintas',()=>{const h=harness();for(const [heading,mode] of [['Saldo e valor por tecido','stock'],['Acompanhamento geral dos pedidos de tecido','purchases'],['Registrar compra recebida / lote','receipt'],['Lotes recebidos e aprovação','lots']])assert.equal(h.stockPanelGroup(heading),mode);});
test('lotes agrupam por NF e fornecedor sem confundir notas de mesmo número',()=>{const h=harness();h.state.lots=[{id:'l1',invoice_number:'10',supplier_id:'s1',lot_code:'A',quantity_received_m:1,quality_status:'APROVADO'},{id:'l2',invoice_number:'10',supplier_id:'s1',lot_code:'B',quantity_received_m:2,quality_status:'PENDENTE'},{id:'l3',invoice_number:'10',supplier_id:'s2',lot_code:'C',quantity_received_m:3,quality_status:'APROVADO'}];const html=h.stockLotsView();assert.equal((html.match(/data-fw-lots-row/g)||[]).length,2);assert.match(html,/2 lote\(s\)/);assert.match(html,/data-fw-open-lot-quality="l2"/);});
test('novo pedido direto fica disponível fora dos filtros de estágio para quem pode registrar',()=>{
 const h=harness();h.state.purchaseOrders=[{id:'p1',supplier_id:'s1',order_number:'TESTE',status:'ABERTA'}];
 const html=h.purchaseOrderView();
 assert.match(html,/data-fw-purchase-meta hidden/);
 assert.match(html,/data-order-id="p1" data-supplier-id="s1"/);
 assert.doesNotMatch(html,/data-fw-new-purchase/);
 h.state.canManagePurchases=true;
 const allowed=h.purchaseOrderView();
 assert.match(allowed,/<button type="button" data-fw-new-purchase>\+ Novo pedido de compra<\/button>/);
 assert.ok(allowed.indexOf('data-fw-new-purchase')<allowed.indexOf('class="fw-purchase-stages"'));
 assert.doesNotMatch(allowed,/<form data-fw-form="purchaseOrder"/);
 assert.doesNotMatch(html,/<details class="fw-po-order"/);
});
test('pedido de tecido solicita número automático e reutiliza a chave em nova tentativa',async()=>{
 const h=harness();
 h.state.fabric=[{id:'f1',standard_id:'s1',supplier_id:'sup',active:true,homologated:true,standard_link_approved:true}];
 const fields={fabric_id:'f1',ordered_m:'15.125',purchase_price_per_m:'25.50'};
 const form={
  dataset:{fwForm:'purchaseOrder'},
  values:{supplier_id:'sup',order_number:'OC 91',ordered_date:'2026-11-24',expected_date:'2026-12-10',payment_days:'30/60',notes:''},
  querySelectorAll:()=>[{querySelector:selector=>({value:fields[selector.slice(6,-1)]})}],
 };
 await h.submit(form);
 await h.submit(form);
 const [first,retry]=h.calls;
 assert.match(first.url,/fabric_create_purchase_order_with_payment$/);
 assert.equal(first.body.p_order_number,null);
 assert.deepEqual(first.body.p_lines,[{fabric_id:'f1',ordered_m:15.125,purchase_price_per_m:25.5}]);
 assert.deepEqual(first.body.p_payment_days,[30,60]);
 assert.equal(first.body.p_idempotency_key,retry.body.p_idempotency_key);
 const html=h.purchaseCreateForm([{id:'sup',trade_name:'Fornecedor'}]);
 assert.match(html,/name="supplier_id"/);
 assert.match(html,/data-fw-add-po-line/);
 assert.match(html,/name="order_number" value="Gerado automaticamente ao salvar" readonly disabled/);
 assert.doesNotMatch(html,/Preparar pedido/);
});
test('abrir avaliação de lote aprovado mostra somente seu histórico',()=>{const h=harness();h.state.lots=[{id:'l1',lot_code:'A',quality_status:'APROVADO',quantity_received_m:1}];h.state.qualityLot='l1';h.state.inspections=[{lot_id:'l1',inspection_status:'APROVADO',notes:'Parecer do lote A'},{lot_id:'l2',notes:'Outro lote'}];const html=h.qualityView();assert.match(html,/Parecer do lote A/);assert.doesNotMatch(html,/Outro lote/);});

test('ajuste da quantidade permite aumentar e diminuir sem descontar OS duas vezes',()=>{const h=harness(),row={produtoId:'P1',pedidoReal:37,needWithoutTracking:57,pendingServiceOrders:20};h.demandDrafts.set('P1','40');assert.equal(h.demandQuantity(row),40);assert.equal(h.demandRequestedPieces(row),60);h.demandDrafts.set('P1','30');assert.equal(h.demandRequestedPieces(row),50);h.demandDrafts.delete('P1');assert.equal(h.demandRequestedPieces(row),57);});
test('pedido de peças rejeita frações, vazio, negativo e zero selecionado',()=>{const h=harness(),row={produtoId:'P1',pedidoReal:10};for(const value of ['1.5','','-1']){h.demandDrafts.set('P1',value);assert.throws(()=>h.demandQuantity(row),/inteira/);}h.demandDrafts.set('P1','0');assert.throws(()=>h.demandRequestedPieces(row),/zerada/);});

test('compra de tecido converte peças em metros e desconta somente compras confirmadas pendentes',()=>{const h=harness();h.state.loaded=true;h.state.fabric=[{id:'f1',name:'Sarja'}];h.state.recipes=[{active:true,product_reference:'P1',fabric_id:'f1',consumption_m_per_piece:2}];h.window.GAO_LINEN_NEED_SNAPSHOT=[{produtoId:'P1',necessidade:10,pedidoReal:10,coverageReady:true}];h.state.purchaseOrders=[{id:'c1',status:'ABERTA',logistics_stage:'CONFIRMADO'},{id:'q1',status:'ABERTA',logistics_stage:'COTACAO'}];h.state.purchaseItems=[{fabric_id:'f1',purchase_order_id:'c1',ordered_m:12,received_m:2},{fabric_id:'f1',purchase_order_id:'q1',ordered_m:100}];const r=h.materialPurchasePlan().fabrics[0];assert.equal(r.needed,20);assert.equal(r.incoming,10);assert.equal(r.buy,10);});
test('peça sem ficha é pendência e não necessidade zero de tecido',()=>{const h=harness();h.state.loaded=true;h.window.GAO_LINEN_NEED_SNAPSHOT=[{produtoId:'P1',produtoNome:'Peça sem consumo',necessidade:10,pedidoReal:10,coverageReady:true}];const p=h.materialPurchasePlan();assert.equal(p.unlinked.length,1);const html=h.materialCoverageView();assert.match(html,/Cálculo parcial/);assert.match(html,/Vincular tecido e consumo/);});
test('OS existente e demanda residual não sofrem desconto duplo na conversão para tecido',()=>{const h=harness();h.state.loaded=true;h.state.fabric=[{id:'f1',name:'Sarja'}];h.state.recipes=[{active:true,product_reference:'P1',fabric_id:'f1',consumption_m_per_piece:2}];h.window.GAO_LINEN_NEED_SNAPSHOT=[{produtoId:'P1',necessidade:15,pedidoReal:10,pendingServiceOrders:5,coverageReady:true}];h.state.orders=[{id:'o1',status:'ABERTA'}];h.state.items=[{id:'i1',order_id:'o1',product_reference:'P1',fabric_id:'f1',ordered_pieces:5,consumption_m_per_piece:2}];assert.equal(h.materialPurchasePlan().fabrics[0].needed,30);h.demandDrafts.set('P1','12');assert.equal(h.materialPurchasePlan().fabrics[0].needed,34);});

test('corte concluído deixa de gerar compra mesmo com entrega pendente',()=>{const h=harness();h.state.fabric=[{id:'f1',name:'Sarja'}];h.state.lots=[{id:'l1',fabric_id:'f1',quality_status:'APROVADO'}];h.state.moves=[{lot_id:'l1',stock_delta_m:100,reserved_delta_m:0}];h.state.tracking=[{id:'t1',quantity:20,delivered:0,product_name:'Peça',cut_status:'CONCLUIDO'}];const p=h.materialPurchasePlan();assert.equal(p.reconciliationPending,true);assert.equal(p.fabrics[0].recorded,100);assert.equal(p.fabrics[0].free,null);assert.equal(p.fabrics[0].buy,0);assert.equal(p.alreadyCut,20);const html=h.materialCoverageView();assert.match(html,/corte concluído/);assert.match(html,/Ajustar consumo real ou sobra/);});

test('consumo vinculado permanece disponível mesmo sem tecido inequívoco',()=>{const h=harness();h.state.loaded=true;h.state.materialLinks=[{product_reference:'P1',consumption_reference_id:'c1',resolution_note:'Confirmar qualidade'}];h.state.consumptionReferences=[{id:'c1',consumption_m_per_piece:1.5}];h.window.GAO_LINEN_NEED_SNAPSHOT=[{produtoId:'P1',produtoNome:'Peça',necessidade:10,pedidoReal:10,coverageReady:true}];assert.equal(h.materialLinkInfo('P1').consumption,1.5);const p=h.materialPurchasePlan();assert.equal(p.unlinked[0].reason,'Confirmar qualidade');const html=h.materialCoverageView();assert.match(html,/15 m/);assert.match(html,/Conferir vínculo/);});

test('editar ficha existente atualiza o mesmo registro com filtro de organização',async()=>{const h=harness();h.state.recipes=[{id:'r1',product_reference:'P1',fabric_id:'f1'}];await h.submit({dataset:{fwForm:'recipe',recipeId:'r1'},values:{product_reference:'P1',product_name:'Peça',fabric_id:'f1',consumption_m_per_piece:'1.5',faction_cost_per_piece:'8',label_cost_per_piece:'0.2',rfid_cost_per_piece:'1',manual_extras_per_piece:'0.3'}});assert.match(h.calls[0].url,/id=eq.r1&organization_id=eq.org/);assert.equal(h.calls[0].body.extras_cost_per_piece,1.5);assert.equal(h.calls[0].body.consumption_m_per_piece,1.5);});
test('conferência da facção permite ativar e inativar ficha sem alterar custos e histórico',async()=>{
 const h=harness();h.state.recipes=[{id:'r1',product_reference:'P1',fabric_id:'f1'}];
 const form={dataset:{fwForm:'recipe',recipeId:'r1',editActive:'true'},values:{product_reference:'P1',product_name:'Peça',fabric_id:'f1',consumption_m_per_piece:'1',active:'on'}};
 await h.submit(form);assert.equal(h.calls[0].body.active,true);
 delete form.values.active;await h.submit(form);assert.equal(h.calls[1].body.active,false);
 delete form.dataset.editActive;await h.submit(form);assert.equal('active' in h.calls[2].body,false);
});
test('ação de conferir vínculo abre modal sem trocar a aba',()=>{assert.match(source,/if\(linkButton\)\{openRecipeDialog\(linkButton.dataset.fwLinkRecipe,null,linkButton\);return;\}/);assert.match(source,/dialog.showModal\(\)/);assert.match(source,/dialog.addEventListener\('cancel'/);});

test('fontes de consumo mostram a peça escolhida e só ampliam a lista quando solicitado',()=>{const h=harness();h.state.consumptionReferences=[{id:'a',variant_key:'a',product_name:'CALCA AZUL P',consumption_m_per_piece:1,source_row:1},{id:'b',variant_key:'b',product_name:'CAMISOLA',consumption_m_per_piece:2,source_row:2}];assert.equal(h.recipeSourceChoices('consumption','CALCA AZUL P').length,1);assert.equal(h.recipeSourceChoices('consumption','CALCA AZUL P','',true).length,2);assert.equal(h.recipeSourceChoices('consumption','CALCA AZUL P','CAMISOLA',true)[0].value,'b');});
test('filtrar fontes preserva a origem selecionada e não mistura camisa de manga longa',()=>{const h=harness();h.state.costReferences=[{id:'c1',product_name:'Camisa Privativo',source_block:'MODELO_A'},{id:'c2',product_name:'Lençol',source_block:'VARIANTES'}];assert.equal(h.recipeSourceChoices('cost','CAMISA ML PRI CINZA P').length,0);assert.equal(h.recipeSourceChoices('cost','CAMISA ML PRI CINZA P','',false,'c2')[0].value,'c2');assert.doesNotMatch(h.recipeSourceChoices('cost','CAMISA PRI AZUL P')[0].label,/linha|custo total/);});

test('padrão da planilha preenche custos sem alterar consumo por tamanho nem somar etiqueta duas vezes',()=>{const h=harness();const fields={cost_reference_id:{value:''},consumption_m_per_piece:{value:'0.9'},faction_cost_per_piece:{value:''},label_cost_per_piece:{value:''},rfid_cost_per_piece:{value:''},manual_extras_per_piece:{value:''}};const form={elements:{namedItem:k=>fields[k]},querySelector:()=>null};h.applyRecipeCost(form,{id:'c1',faction_cost_per_piece:8,label_cost_per_piece:0.2,rfid_cost_per_piece:1,extras_cost_per_piece:2});assert.equal(fields.consumption_m_per_piece.value,'0.9');assert.equal(fields.faction_cost_per_piece.value,8);assert.equal(fields.manual_extras_per_piece.value,2);assert.equal(fields.cost_reference_id.value,'c1');});
test('RFID e etiqueta usam o padrão homologado pelo usuário, inclusive quando a fonte está zerada',()=>{const h=harness();const values=h.recipeCostValues({id:'c1',label_cost_per_piece:0,rfid_cost_per_piece:null});assert.equal(values.label_cost_per_piece,0.22);assert.equal(values.rfid_cost_per_piece,1.98);});
test('insumos agrupados da fonte não são duplicados com RFID e etiqueta padrão',()=>{const h=harness();const values=h.recipeCostValues({id:'c1',source_block:'VARIANTES',extras_cost_per_piece:2.2});assert.equal(values.manual_extras_per_piece,0);assert.equal(values.label_cost_per_piece+values.rfid_cost_per_piece+values.manual_extras_per_piece,2.2);});

test('ficha oferece padrão GAO e preserva a referência já escolhida dentro do grupo',()=>{const h=harness();h.state.standards=[{id:'s1',code:'GAO-T1',name:'Camisaria azul',active:true}];h.state.fabric=[{id:'a',code:'COMERCIAL-A',standard_id:'s1',active:true,homologated:true,standard_link_approved:true},{id:'b',code:'COMERCIAL-B',standard_id:'s1',active:true,homologated:true,standard_link_approved:true}];const options=h.internalFabricOptions('b');assert.match(options,/value="b" selected/);assert.match(options,/GAO-T1/);assert.doesNotMatch(options,/COMERCIAL-A|COMERCIAL-B/);assert.equal(h.planningFabrics().length,1);assert.match(h.recipeView(),/GAO-T1/);});
test('referência sem equivalência aprovada permanece separada no planejamento',()=>{const h=harness();h.state.standards=[{id:'s1',code:'GAO-T1',name:'Camisaria',active:true}];h.state.fabric=[{id:'a',standard_id:'s1',active:true,homologated:true,standard_link_approved:true},{id:'b',standard_id:'s1',active:true,homologated:true,standard_link_approved:false}];assert.equal(h.planningFabrics().length,2);});
test('compra recusa referência comercial do fornecedor errado antes de gravar',async()=>{const h=harness();h.state.fabric=[{id:'f1',standard_id:'s1',supplier_id:'vendorA',active:true,homologated:true,standard_link_approved:true}];const row={querySelector(selector){return{value:selector.includes('fabric_id')?'f1':'10'}}};await assert.rejects(h.submit({dataset:{fwForm:'purchaseOrder'},values:{supplier_id:'vendorB',order_number:'TESTE'},querySelectorAll:()=>[row]}),/fornecedor selecionado/);assert.equal(h.calls.length,0);});

test('produtos acabados aparecem separados e não entram na seleção de tecido em metros',()=>{const h=harness();h.state.standards=[{id:'s1',code:'T1',name:'CAMISARIA AZUL CLARO',active:true,material_kind:'TECIDO'},{id:'p1',code:'PA1',name:'TOALHA',active:true,material_kind:'PRODUTO_ACABADO'},{id:'old',code:'OLD',name:'Nome antigo',active:false,material_kind:'TECIDO'}];h.state.fabric=[{id:'f1',standard_id:'s1',active:true,homologated:true,standard_link_approved:true},{id:'f2',standard_id:'p1',active:true,homologated:true,standard_link_approved:true}];const html=h.standardsManagementView();assert.match(html,/Produtos acabados/);assert.match(html,/TOALHA/);assert.doesNotMatch(html,/Nome antigo/);assert.doesNotMatch(h.internalFabricOptions(),/TOALHA/);});

test('conciliação confirma por registro e volta a pendente se a programação mudar',()=>{
 const h=harness(),row={id:'t',quantity:10,delivered:0,cut_status:'PENDENTE',product_reference:'P'};
 assert.equal(h.trackingReconciled(row),false);
 h.state.reconciliations=[{tracking_id:'t',reserved_m:10,consumed_m:0,tracking_snapshot:{quantity:10,delivered:0,cut_status:'PENDENTE',product_reference:'P'}}];
 assert.equal(h.trackingReconciled(row),true);assert.equal(h.trackingReconciled({...row,delivered:1}),false);assert.equal(h.trackingReconciled({...row,cut_status:'CONCLUIDO'}),false);
});
test('plano abate consumo conciliado, preserva reservas e não cria OS duplicada',()=>{
 const h=harness();h.state.fabric=[{id:'f',name:'Teste'}];h.state.lots=[{id:'l',fabric_id:'f',quality_status:'APROVADO'}];h.state.moves=[{lot_id:'l',stock_delta_m:100,reserved_delta_m:0},{lot_id:'l',stock_delta_m:-30,reserved_delta_m:20}];h.state.recipes=[{id:'r',active:true,product_reference:'P',fabric_id:'f',consumption_m_per_piece:1}];
 const row={id:'t',quantity:80,delivered:0,cut_status:'PENDENTE',product_reference:'P'};h.state.tracking=[row];
 assert.equal(h.materialPurchasePlan().reconciliationPending,true);
 h.state.reconciliations=[{tracking_id:'t',reserved_m:20,consumed_m:30,returned_m:0,tracking_snapshot:{quantity:80,delivered:0,cut_status:'PENDENTE',product_reference:'P'}}];
 const plan=h.materialPurchasePlan();assert.equal(plan.reconciliationPending,false);assert.equal(plan.fabrics[0].needed,50);assert.equal(plan.fabrics[0].recorded,70);assert.equal(plan.fabrics[0].free,50);assert.equal(plan.fabrics[0].reserved,20);assert.equal(h.state.items.length,0);
});
test('consulta da OC mostra produtos, notas, lotes, recebimento e edição sem listas expansíveis',()=>{
 const h=harness();h.state.fabric=[{id:'f',code:'TEC',name:'Tecido'}];h.state.purchaseOrders=[{id:'p',order_number:'TESTE',status:'ABERTA',supplier_id:'sup'}];h.state.purchaseItems=[{id:'i',purchase_order_id:'p',fabric_id:'f',ordered_m:10,received_m:5}];h.state.purchaseReceipts=[{purchase_order_item_id:'i',lot_id:'l'}];h.state.lots=[{id:'l',invoice_number:'NF-TESTE',lot_code:'LOTE',quantity_received_m:5,quality_status:'APROVADO'}];
 h.state.canManagePurchases=true;
 const html=h.purchaseOrderBody(h.state.purchaseOrders[0]);
 assert.match(html,/NF-TESTE/);assert.match(html,/Data efetiva do pagamento/);assert.match(html,/invoice:sup:NF-TESTE/);assert.match(html,/LOTE/);assert.match(html,/Receber este produto/);assert.match(html,/Editar pedido/);assert.doesNotMatch(html,/<details/);
 const group={orders:[{id:'p'}]};
 assert.match(h.purchaseSupplierBody(group),/Editar pedido/);
 h.state.canManagePurchases=false;
 assert.doesNotMatch(h.purchaseSupplierBody(group),/Editar pedido/);
});

test('conciliação usa saldo único do padrão GAO sem exigir escolha de lote',()=>{
 const h=harness();h.state.standards=[{id:'s',code:'GAO-TEST',name:'CIRURGICO TESTE'}];h.state.fabric=[{id:'f',name:'Comercial',standard_id:'s'},{id:'other',name:'Incompatível'}];h.state.recipes=[{active:true,product_reference:'P',fabric_id:'f'}];h.state.lots=[{id:'l',fabric_id:'f',quality_status:'APROVADO'},{id:'l2',fabric_id:'f',quality_status:'APROVADO'},{id:'bad',fabric_id:'other',quality_status:'APROVADO'}];h.state.moves=[{lot_id:'l',stock_delta_m:10,reserved_delta_m:2},{lot_id:'l2',stock_delta_m:20,reserved_delta_m:3},{lot_id:'bad',stock_delta_m:999,reserved_delta_m:0}];
 const html=h.reconciliationLine({product_reference:'P'},{reserved_m:4,consumed_m:8,returned_m:1});assert.match(html,/CIRURGICO TESTE/);assert.match(html,/Saldo total registrado: 30 m/);assert.match(html,/Reservado: 5 m/);assert.match(html,/compras mais antigas/);assert.doesNotMatch(html,/<select|Escolher|Outro lote|Remover lote/);assert.match(html,/name="consumed_m"[^>]+value="8"/);
});

test('falta de tecido desconta estoque e compras confirmadas, sem emitir pedido automático',()=>{
 const h=harness();h.state.fabric=[{id:'f',name:'Teste'}];h.state.recipes=[{active:true,product_reference:'P',fabric_id:'f',consumption_m_per_piece:2}];h.state.lots=[{id:'l',fabric_id:'f',quality_status:'APROVADO'}];h.state.moves=[{lot_id:'l',stock_delta_m:100,reserved_delta_m:20}];h.state.purchaseOrders=[{id:'confirmed',status:'ABERTA',logistics_stage:'EM_TRANSPORTE'},{id:'quote',status:'ABERTA',logistics_stage:'COTACAO'},{id:'cancelled',status:'CANCELADA'}];h.state.purchaseItems=[{purchase_order_id:'confirmed',fabric_id:'f',ordered_m:30,received_m:10},{purchase_order_id:'quote',fabric_id:'f',ordered_m:100,received_m:0},{purchase_order_id:'cancelled',fabric_id:'f',ordered_m:100,received_m:0}];
 const p=h.reconciliationStockPlan({id:'t',product_reference:'P',quantity:70});assert.equal(p.needed,140);assert.equal(p.available,80);assert.equal(p.incoming,20);assert.equal(p.missing,40);assert.equal(h.calls.length,0);
});
test('corrigir conciliação não desconta novamente a reserva e consumo da própria programação',()=>{
 const h=harness();h.state.fabric=[{id:'f'}];h.state.recipes=[{active:true,product_reference:'P',fabric_id:'f',consumption_m_per_piece:1}];h.state.lots=[{id:'l',fabric_id:'f',quality_status:'APROVADO'}];h.state.moves=[{lot_id:'l',stock_delta_m:60,reserved_delta_m:20}];h.state.reconciliations=[{tracking_id:'t',lot_id:'l',reserved_m:10,consumed_m:50,returned_m:10}];const p=h.reconciliationStockPlan({id:'t',product_reference:'P',quantity:100});assert.equal(p.available,90);assert.equal(p.missing,10);
});

test('apenas o corte pendente gera compra e tem memória de cálculo',()=>{
 const h=harness();h.state.fabric=[{id:'f',name:'Padrão'}];h.state.recipes=[{active:true,product_reference:'P',fabric_id:'f',consumption_m_per_piece:2}];h.state.lots=[{id:'l',fabric_id:'f',quality_status:'APROVADO'}];h.state.moves=[{lot_id:'l',stock_delta_m:100,reserved_delta_m:0}];h.state.tracking=[{id:'a',quantity:30,delivered:0,product_reference:'P',cut_status:'PENDENTE'},{id:'b',quantity:40,delivered:0,product_reference:'P',cut_status:'CONCLUIDO'}];
 const p=h.materialPurchasePlan();assert.equal(p.fabrics[0].needed,60);assert.equal(p.fabrics[0].buy,0);assert.equal(p.fabrics[0].sources.length,1);assert.equal(h.calls.length,0);const html=h.materialCoverageView();assert.match(html,/planejamento automático/);assert.match(html,/Ver origem dos metros/);assert.match(html,/30 peças × 2 m\/peça = 60 m/);assert.match(html,/<details class="fw-panel"><summary>Ajustar consumo real/);assert.doesNotMatch(html,/A compra não pode ser concluída/);
});
test('reserva alheia à programação reduz saldo projetado sem contar reserva própria duas vezes',()=>{
 const h=harness();h.state.fabric=[{id:'f'}];h.state.recipes=[{active:true,product_reference:'P',fabric_id:'f',consumption_m_per_piece:1}];h.state.lots=[{id:'l',fabric_id:'f',quality_status:'APROVADO'}];h.state.moves=[{lot_id:'l',stock_delta_m:100,reserved_delta_m:80}];h.state.tracking=[{id:'a',quantity:50,delivered:0,product_reference:'P'}];assert.equal(h.materialPurchasePlan().fabrics[0].buy,30);h.state.reconciliations=[{tracking_id:'a',lot_id:'l',reserved_m:50,consumed_m:0,returned_m:0}];assert.equal(h.materialPurchasePlan().fabrics[0].buy,0);
});

test('campos de ajuste arredondam o cálculo para três casas decimais',()=>{const h=harness();assert.match(h.reconciliationLine({product_reference:'P'},{reserved_m:182*2.05}),/name="reserved_m"[^>]+value="373.1"/);});

test('padrão Cinza e demais padrões aparecem mesmo sem referência comercial ou estoque',()=>{const h=harness();h.state.standards=[{id:'gray',active:true,code:'GAO-TEC-007',name:'CAMISARIA CINZA',material_kind:'TECIDO'},{id:'finished',active:true,code:'PA',name:'TOALHA',material_kind:'PRODUTO_ACABADO'}];const html=h.internalFabricOptions();assert.match(html,/CAMISARIA CINZA/);assert.match(html,/value="standard:gray"/);assert.doesNotMatch(html,/TOALHA/);});

test('programação em estoque fica coberta; campo em branco gera tecido a comprar',()=>{
 const h=harness();h.state.fabric=[{id:'f',name:'Padrão'}];h.state.recipes=[{active:true,product_reference:'P',fabric_id:'f',consumption_m_per_piece:2}];
 h.state.tracking=[{id:'reserved',quantity:50,delivered:10,product_reference:'SEM-FICHA',cut_status:'PENDENTE',fabric_stock_note:' Em Estoque '},{id:'missing',quantity:30,delivered:5,product_reference:'P',cut_status:'PENDENTE',fabric_stock_note:'  '},{id:'cut',quantity:70,delivered:0,product_reference:'P',cut_status:'CONCLUIDO'}];
 const plan=h.materialPurchasePlan();
 assert.equal(plan.reservedCut,40);
 assert.equal(plan.alreadyCut,70);
 assert.equal(plan.unlinked.length,0);
 assert.equal(plan.fabrics[0].needed,50);
 assert.equal(plan.fabrics[0].buy,50);
 assert.match(h.materialCoverageView(),/40 peças aguardam corte com tecido já reservado/);
});

test('pedido novo envia condição e parcelamento sem confundir prazo de entrega',async()=>{
 const h=harness();
 h.state.fabric=[{id:'fabric',standard_id:'standard',supplier_id:'supplier',active:true,homologated:true,standard_link_approved:true}];
 const row={querySelector:selector=>({value:{'[name=fabric_id]':'fabric','[name=ordered_m]':'200','[name=purchase_price_per_m]':'10'}[selector]})};
 const form={dataset:{fwForm:'purchaseOrder'},values:{supplier_id:'supplier',order_number:'OC-1',ordered_date:'2026-11-17',expected_date:'2026-12-08',payment_terms:' Boleto parcelado ',payment_days:'30 / 60, 90'},querySelectorAll:()=>[row]};
 assert.match(h.purchaseCreateForm([]),/name="payment_terms"/);
 assert.match(h.purchaseCreateForm([]),/name="payment_days"/);
 await h.submit(form);
 assert.match(h.calls[0].url,/fabric_create_purchase_order_with_payment$/);
 assert.equal(h.calls[0].body.p_payment_terms,'Boleto parcelado');
 assert.deepEqual(h.calls[0].body.p_payment_days,[30,60,90]);
 assert.equal(h.calls[0].body.p_expected_date,'2026-12-08');
 form.values.payment_days='30/-60';
 await assert.rejects(h.submit(form),/dias inteiros/);
 assert.equal(h.calls.length,1);
 form.values.payment_days='0';
 await h.submit(form);
 assert.deepEqual(h.calls[1].body.p_payment_days,[0]);
});

test('relatórios geral, por fornecedor e individual mostram o prazo de pagamento da OC',()=>{
 const {state}=harness();
 state.suppliers=[{id:'supplier',trade_name:'Fornecedor A',payment_terms:'Condição padrão',lead_days:12}];
 state.purchaseOrders=[
  {id:'first',supplier_id:'supplier',order_number:'OC-1',status:'ABERTA',payment_terms:'Boleto & comprovante',payment_days:[30,60]},
  {id:'second',supplier_id:'supplier',order_number:'OC-2',status:'ABERTA',payment_terms:'À vista',payment_days:[0]},
  {id:'legacy',supplier_id:'supplier',order_number:'OC-3',status:'ABERTA'}
 ];
 for(const filter of [{},{supplierId:'supplier'},{orderId:'first'}]){
  const html=renderPurchaseReport(state,filter);
  assert.match(html,/Boleto &amp; comprovante/);
  assert.match(html,/30 \/ 60 dias/);
  if(!filter.orderId)assert.match(html,/À vista · (?:<b>Prazo de pagamento<\/b> )?0 dias/);
 }
 const old=renderPurchaseReport(state,{orderId:'legacy'});
 assert.match(old,/Prazo de entrega \(dias\)/);
 assert.match(old,/Prazo de pagamento<\/b> —/);
});

test('produto fora da previsão não pode gerar OS pelo mapa',async()=>{
 const h=harness();
 h.state.forecastPreferences=[{product_reference:'2625',include_in_forecast:false}];
 h.window.GAO_LINEN_NEED_SNAPSHOT=[{produtoId:'2625',produtoNome:'Camisola',pedidoReal:206,coverageReady:true}];
 h.document.querySelectorAll=()=>[{dataset:{fwDemand:'2625'}}];
 await assert.rejects(h.createOrder(),/fora da previsão automática/);
 assert.equal(h.calls.length,0);
});

test('matriz em Cadastros mostra a preferência salva por referência, inclusive itens fora da previsão',()=>{
 const h=harness();
 h.state.loaded=true;
 h.state.canOperateFaction=true;
 h.state.recipes=[{product_reference:'2625',product_name:'Camisola'},{product_reference:'3219',product_name:'Camisa'}];
 h.state.forecastPreferences=[{product_reference:'2625',include_in_forecast:false}];
 const html=h.forecastProductMatrix();
 assert.match(html,/Matriz de produtos/);
 assert.match(html,/data-fw-forecast-setting="2625"[^>]*> Incluir/);
 assert.doesNotMatch(html,/data-fw-forecast-setting="2625"[^>]*checked/);
 assert.match(html,/data-fw-forecast-setting="3219"[^>]*checked/);
});

test('emissão por fornecedor inclui apenas as OCs selecionadas e soma os seus valores',()=>{
 const data={
  purchaseOrders:[
   {id:'a',order_number:'OC-ALFA',supplier_id:'s',status:'ABERTA'},
   {id:'b',order_number:'OC-BETA',supplier_id:'s',status:'ABERTA'},
   {id:'c',order_number:'OC-GAMA',supplier_id:'other',status:'ABERTA'},
   {id:'d',order_number:'OC-DELTA',supplier_id:'s',status:'ABERTA'}
  ],
  purchaseItems:[
   {id:'i',purchase_order_id:'a',ordered_m:10,purchase_price_per_m:5},
   {id:'j',purchase_order_id:'b',ordered_m:100,purchase_price_per_m:5},
   {id:'k',purchase_order_id:'c',ordered_m:1000,purchase_price_per_m:5},
   {id:'l',purchase_order_id:'d',ordered_m:20,purchase_price_per_m:5}
  ],
  suppliers:[{id:'s',legal_name:'Fornecedor A'},{id:'other',legal_name:'Fornecedor B'}],
  purchaseReceipts:[],lots:[],fabric:[],standards:[]
 };
 const report=renderPurchaseReport(data,{supplierId:'s',orderIds:['a','c','d','a']});
 assert.match(report,/Ordens de compra selecionadas/);
 assert.match(report,/OC-ALFA/);
 assert.match(report,/OC-DELTA/);
 assert.doesNotMatch(report,/OC-BETA|OC-GAMA|Fornecedor B/);
 assert.match(report,/Valor previsto confirmado<\/strong><b>R\$\s*150,00/);
 assert.doesNotMatch(renderPurchaseReport(data,{supplierId:'s',orderIds:[]}),/OC-ALFA|OC-BETA|OC-DELTA/);
});

test('contagem da facção prefere o inventário informado na Provisão para tecido vinculado',()=>{
 const h=harness();
 const fabric={standard_id:'azul',standard_link_approved:true};
 h.state.standards=[{id:'azul',code:'GAO-TEC-001'}];
 h.state.factionCounts=[{source_key:'importado',material:'Azul claro',supplier_or_brand:'Santista',physical_m:138}];
 assert.equal(h.physicalFactionMeters(fabric),138);
 assert.equal(h.physicalFactionMeters(fabric,[{material:'Azul claro',supplier_or_brand:'santista',physical_m:2992}]),2992);
 assert.equal(h.physicalFactionMeters(fabric,[{material:'Azul claro',supplier_or_brand:'Santista',physical_m:0}]),0);
 assert.equal(h.physicalFactionMeters(fabric,[{material:'Azul claro',supplier_or_brand:'Outro',physical_m:80}]),null);
});

test('exclusão de saldo gera movimento rastreável sem apagar o lote nem a compra',async()=>{
 const h=harness();Object.assign(h.state,{canManagePurchases:true,canOperateFaction:true,lots:[{id:'l1'}],moves:[{lot_id:'l1',stock_delta_m:5000,reserved_delta_m:0}]});
 await h.changeLotAvailability('l1',false,'request-1','Entrada incorreta',5000);
 const body=h.calls[0].body;assert.equal(body.p_movement_type,'AJUSTE_SAIDA');assert.equal(body.p_quantity_m,5000);assert.equal(body.p_order_item_id,null);assert.equal(body.p_idempotency_key,'lot-exclude:request-1');assert.match(body.p_notes,/Entrada incorreta/);
 assert.equal(h.state.lots.length,1);assert.match(h.lotActions('l1'),/data-fw-exclude-lot/);
});
test('exclusão bloqueia reserva, falta de motivo, saldo alterado e conta sem permissão',async()=>{
 const h=harness();Object.assign(h.state,{canManagePurchases:true,canOperateFaction:true,lots:[{id:'l1'}],moves:[{lot_id:'l1',stock_delta_m:5000,reserved_delta_m:100}]});
 assert.match(h.lotActions('l1'),/disabled/);await assert.rejects(h.changeLotAvailability('l1',false,'r','Motivo',5000),/reservas/);
 h.state.moves[0].reserved_delta_m=0;
 await assert.rejects(h.changeLotAvailability('l1',false,'r','',5000),/motivo/);
 await assert.rejects(h.changeLotAvailability('l1',false,'r','Motivo',4999),/saldo mudou/);
 h.state.canManagePurchases=false;assert.equal(h.lotActions('l1'),'');await assert.rejects(h.changeLotAvailability('l1',false,'r','Motivo',5000),/permissão/);assert.equal(h.calls.length,0);
});
test('restauração referencia o movimento original e impede nova entrada após restaurar',async()=>{
 const h=harness();Object.assign(h.state,{canManagePurchases:true,canOperateFaction:true,lots:[{id:'l1'}],moves:[{id:'ex1',lot_id:'l1',quantity_m:5000,stock_delta_m:-5000,reserved_delta_m:0,idempotency_key:'lot-exclude:r'},{lot_id:'l1',stock_delta_m:5000,reserved_delta_m:0}]});
 assert.match(h.lotActions('l1'),/Restaurar saldo/);await h.changeLotAvailability('l1',true);
 assert.equal(h.calls[0].body.p_movement_type,'AJUSTE_ENTRADA');assert.equal(h.calls[0].body.p_idempotency_key,'lot-restore:ex1');
 h.state.moves.push({lot_id:'l1',stock_delta_m:5000,idempotency_key:'lot-restore:ex1'});
 await assert.rejects(h.changeLotAvailability('l1',true),/saldo mudou/);assert.equal(h.calls.length,1);
});

test('histórico de lote separa recebido e saldo atual nas colunas correspondentes',()=>{const h=harness();h.state.lots=[{id:'l1',fabric_id:'f1',quantity_received_m:5000}];h.state.moves=[{lot_id:'l1',stock_delta_m:5000},{lot_id:'l1',stock_delta_m:-5000}];const html=h.stockLotsView();assert.match(html,/<th>Recebido<\/th><th>Saldo atual<\/th>/);assert.match(html,/5\.000 m<\/td><td>0 m<\/td>/);});


test('filtro de fornecedor inclui peças prontas sem exigir compra de tecido',()=>{
 const h=harness();h.state.suppliers=[{id:'fabric',trade_name:'Tecido'},{id:'ready',trade_name:'UNITEXTIL'},{id:'unused',trade_name:'Sem pedido'}];
 h.state.purchaseOrders=[{id:'f1',supplier_id:'fabric',status:'ABERTA'}];h.state.pieceOrders=[{id:'p1',supplier_id:'ready'}];
 const html=h.purchaseOrderView();const select=html.match(/data-fw-report-supplier>[\s\S]*?<\/select>/)[0];
 assert.match(select,/UNITEXTIL/);assert.match(select,/Tecido/);assert.doesNotMatch(select,/Sem pedido/);
});
