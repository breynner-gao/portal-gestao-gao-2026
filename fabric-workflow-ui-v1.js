import {bindGaoDispatch,buildMapDispatchChoices} from '/fabric-faction-dispatch-v1.mjs?v=7';
import {invoicePaymentKey,localDay} from '/textile-cost-rules-v1.mjs?v=5';
import {createTextileCostDashboard} from '/textile-cost-dashboard-v1.mjs?v=9';
import {groupPurchaseCards,supplierCards} from '/fabric-purchase-cards-v1.mjs?v=1';
import { purchaseReportStatuses, renderPurchaseReport, formatPurchasePaymentDays } from '/fabric-purchase-report-v1.mjs?v=6';
import { openReport as openPurchaseReportWindow } from '/relave-report-export-v1.mjs?v=1';
import {createFactionWorkflow} from '/fabric-faction-workflow-v1.mjs?v=25';
import {createFactionDesk} from '/fabric-faction-portal-v1.mjs?v=6';
import {createFabricWorkbookImport} from '/fabric-workbook-import-v1.mjs?v=1';
import {buildPendingProductionCoverage,applyPendingProductionCoverage,compactDimensionKey} from '/linen-risk-rules-v150.mjs?v=230';
import {createBuyingController} from '/linen-buying-controller-v1.mjs?v=14';
import { fabricCatalogVariantKey, fabricInvoiceAliasKey, summarizeFabricPurchaseOrder, groupPendingFabricLotsByInvoice, latestFabricConsumptionByVariant, fabricCostReferenceLabel, normalizeFabricNumber, serviceOrderDueDate } from '/fabric-workflow-rules-v1.mjs?v=3'; import {sameFabricStandard,groupFabricStandards,purchaseReferenceChoices} from '/fabric-standard-rules-v1.mjs?v=2';
(() => {
'use strict';
const SB='https://fquzuxdqvhecijjuxbmg.supabase.co';
const KEY='sb_publishable_icrk6TaZexgiSIq63zX_ng_40JGaYlJ';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const n=normalizeFabricNumber;
const br=(v,d=2)=>n(v).toLocaleString('pt-BR',{maximumFractionDigits:d});
const uid=()=>crypto.randomUUID();
const costParams=globalThis.location?new URLSearchParams(globalThis.location.search):null;
const costMonth=costParams?.get('mes');
const selectedCostMonth=/^\d{4}-(0[1-9]|1[0-2])$/.test(costMonth||'')?costMonth:null;
const directMovements=globalThis.location?.hash==='#movimentacoes-enxoval';
const directFactionRoute=globalThis.location?.pathname.replace(/\/+$/,'')==='/enxoval-tecidos/faccao';
const state={budgetMonth:selectedCostMonth||new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit'}).format(new Date()),budgets:[],budgetError:false,factionCounts:[],factionCountsError:false,org:null,session:null,tab:costParams?.get('tela')==='custos'?'cost':directFactionRoute?'faction-desk':'overview',qualityInvoice:'',fabric:[],standards:[],suppliers:[],recipes:[],lots:[],orders:[],items:[],moves:[],returns:[],purchaseOrders:[],purchaseItems:[],purchaseReceipts:[],aliases:[],inspections:[],tracking:[],cuts:[],consumptionReferences:[],materialLinks:[],reconciliations:[],costReferences:[],pieceOrders:[],pieceReceipts:[],enfestos:[],loaded:false,busy:false,error:'',snapshot:[],mode:!directMovements};
const style=document.createElement('style');style.textContent='.fw-shell{margin:14px 0;color:#082d52}.fw-head,.fw-panel{background:#fff;border:1px solid #d5e2ef;border-radius:12px;padding:16px;margin:10px 0}.fw-head{display:flex;justify-content:space-between;align-items:center;background:#eef7ff}.fw-head small{font-weight:900;letter-spacing:.12em;color:#0879c9}.fw-head h2{margin:5px 0}.fw-head p,.fw-panel p{color:#54708e;margin:6px 0 12px}.fw-tabs{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}.fw-tabs button,.fw-panel button{border:0;border-radius:8px;background:#3188cc;color:white;padding:9px 12px;font-weight:800}.fw-tabs button{background:#fff;color:#174a78;border:1px solid #b9d1e8}.fw-tabs button.active{background:#3188cc;color:white}.fw-panel h3{margin:0 0 10px}.fw-panel table{width:100%;border-collapse:collapse;min-width:780px;font-size:13px}.fw-panel th,.fw-panel td{text-align:left;padding:9px;border-bottom:1px solid #e7eef5;vertical-align:top}.fw-panel th{background:#f3f8fd;color:#54708e}.fw-panel td small{display:block;color:#7890a8;margin-top:4px}.fw-po-line{display:flex;flex-wrap:wrap;gap:8px;align-items:center;width:100%}.fw-po-order{border-top:1px solid #e7eef5;padding-top:8px;margin-top:12px}.fw-status{display:inline-block;background:#eef5fb;border-radius:999px;padding:4px 9px;color:#174a78;font-size:12px;font-weight:800}.fw-po-summary{grid-template-columns:repeat(5,1fr);margin:12px 0}.fw-po-order h4{margin:8px 0}.fw-purchase-orders>form{margin:10px 0 14px}.fw-panel form{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.fw-panel input,.fw-panel select{padding:9px;border:1px solid #b9d1e8;border-radius:8px;min-width:150px}.fw-panel form button{min-height:38px}.fw-cards{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.fw-cards article{background:#fff;border:1px solid #d5e2ef;border-radius:10px;padding:14px}.fw-cards small,.fw-cards b{display:block}.fw-cards small{color:#54708e}.fw-cards b{font-size:22px;margin-top:7px}.fw-error{background:#fff0f0;border:1px solid #f4bcbc;color:#9b1c1c;padding:10px;border-radius:8px}.fw-note{padding:10px;color:#54708e}.fw-table-scroll{overflow:auto}.fw-catalog-edit{border:1px solid #e1eaf3;border-radius:9px;padding:10px;margin:8px 0}.fw-catalog-edit summary{cursor:pointer}.fw-catalog-edit form{margin-top:10px}.fw-catalog-edit label,.fw-panel form label{display:flex;gap:6px;align-items:center}.fw-alias-row{border-bottom:1px solid #e7eef5;padding:8px}#gao-linen-risk-shell.fw-mode>.lr150-shell{display:none!important}#gao-linen-risk-shell>#gao-fabric-flow:not([hidden]){display:block!important}@media(max-width:760px){.fw-cards{grid-template-columns:1fr}.fw-po-summary{grid-template-columns:1fr}.fw-panel form input,.fw-panel form select{width:100%}.fw-head{align-items:start;gap:8px;flex-direction:column}}';document.head.appendChild(style);

style.textContent+='.fw-panel button[data-fw-exclude-lot]{background:#fff1f1;color:#9b1c1c;border:1px solid #efb8b8}.fw-panel button[data-fw-restore-lot]{background:#e7f3ff;color:#123b60;border:1px solid #b9d1e8}.fw-panel button[data-fw-exclude-lot]:disabled{opacity:.5;cursor:not-allowed}';
style.textContent+='.fw-source-picker{display:grid!important;gap:6px;width:100%;font-weight:800;color:#54708e}.fw-source-picker select{width:100%;max-width:100%}[data-fw-consumption-note]{display:block;width:100%;padding:2px 0;font-size:12px;line-height:1.5}';
style.textContent+=`
.fw-po-supplier-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,17rem),1fr));gap:14px;margin-top:14px}
.fw-panel .fw-po-supplier{display:grid;gap:8px;justify-items:start;text-align:left;min-width:0;padding:16px;border:1px solid #b9d6ec;border-radius:12px;background:#f2f8fe;color:#123b60;font-weight:500;cursor:pointer;overflow-wrap:anywhere}
.fw-panel .fw-po-supplier:hover{background:#e5f1fc;border-color:#3188cc}
.fw-panel .fw-po-supplier:focus-visible,.fw-po-popup button:focus-visible{outline:2px solid #0879c9;outline-offset:3px}
.fw-po-supplier strong{font-size:1.15rem;color:#082d52}
.fw-po-supplier span:nth-child(2){font-weight:800}
.fw-po-supplier span:last-child{color:#174a78;font-weight:750}
.fw-recipe-dialog.fw-po-popup{box-sizing:border-box;width:min(1040px,calc(100% - 24px));max-height:90dvh;background:#f3f8fd;color:#082d52;border:1px solid #b9d6ec;overflow:auto}
.fw-po-popup .fw-modal-head{display:flex;align-items:center;justify-content:space-between;gap:12px;background:#f3f8fd;color:#082d52}
.fw-po-popup .fw-modal-head h2{min-width:0;overflow-wrap:anywhere;font-size:clamp(1.15rem,3vw,1.6rem)}
.fw-po-popup .fw-modal-head button{width:auto;min-width:0;height:auto}
.fw-po-popup .fw-panel{color:#082d52}
.fw-po-popup .fw-panel th{color:#123b60}
.fw-po-popup .fw-panel table{min-width:36rem}
.fw-po-popup .fw-po-actions{display:flex;flex-wrap:wrap;gap:8px}
.fw-po-popup .fw-po-actions button{min-height:42px;cursor:pointer}
.fw-po-popup .fw-po-actions button[data-fw-view-purchase],.fw-po-popup .fw-po-actions button[data-fw-po-close]{background:#e8f3fd;color:#123b60}
.fw-po-popup .fw-po-actions button.fw-exclude-po{background:#fff1f1;color:#9b1c1c;border:1px solid #efb8b8}
.fw-po-popup .fw-po-facts,.fw-po-popup .fw-po-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,13rem),1fr));gap:10px;margin:0 0 12px}
.fw-po-popup .fw-po-facts div{border-radius:8px;background:#eef5fb;padding:10px 12px;overflow-wrap:anywhere}
.fw-po-popup .fw-po-facts dt{font-size:.8rem;font-weight:750;color:#40698b}
.fw-po-popup .fw-po-facts dd{margin:3px 0 0}
.fw-po-popup .fw-panel form.fw-po-edit-form,.fw-po-popup .fw-panel form[data-fw-form="purchaseOrder"]{display:block}
.fw-po-popup .fw-po-line{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,10rem),1fr));gap:10px;align-items:end;padding:12px 0;border-top:1px solid #d5e2ef}
.fw-po-popup [data-fw-po-lines]{margin-bottom:12px}
.fw-po-popup .fw-panel .fw-field{display:grid;min-width:0;color:#123b60;font-weight:750}
.fw-po-popup .fw-field input,.fw-po-popup .fw-field select,.fw-po-popup .fw-field textarea{box-sizing:border-box;min-width:0;width:100%;background:#fff;color:#082d52}
.fw-po-popup .fw-field textarea{border:1px solid #b9d1e8;border-radius:8px;padding:9px;resize:vertical}
.fw-po-popup .fw-field input[readonly]{background:#eef3f8;color:#40698b}
.fw-po-popup .fw-po-notes{grid-column:1/-1}
.fw-po-popup .fw-po-product{margin:16px 0;padding:12px 0;border-top:1px solid #d5e2ef}
.fw-po-order-list{display:grid;gap:10px}
.fw-po-selection{display:flex;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:12px}
.fw-po-selection label,.fw-po-pick{display:flex;align-items:center;gap:8px;color:#123b60;font-weight:750}
.fw-po-popup .fw-panel input[type=checkbox]{width:18px;height:18px;margin:0;accent-color:#0879c9;flex:none}
.fw-po-pick{margin-bottom:5px}
.fw-po-selection button:disabled{opacity:.55;cursor:default}
.fw-po-order-entry{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:12px;padding:12px;border:1px solid #d5e2ef;border-radius:9px}
.fw-po-order-entry h3{margin:0 0 4px}
.fw-po-order-entry p{margin:6px 0 0}
@media(max-width:620px){.fw-po-order-entry{grid-template-columns:1fr}.fw-po-popup .fw-panel{padding:12px}.fw-po-popup .fw-panel th,.fw-po-popup .fw-panel td{padding:7px}}
`;
const headers=()=>({apikey:KEY,Authorization:'Bearer '+state.session.access_token,'Content-Type':'application/json',Prefer:'return=representation'});
async function api(path,opts={}){const r=await fetch(SB+path,{...opts,headers:{...headers(),...(opts.headers||{})}});const t=await r.text();let d;try{d=t?JSON.parse(t):null}catch{d=t}if(!r.ok)throw Error(d?.message||d?.details||d?.hint||String(d||'Falha no Supabase'));return d}
async function rpc(name,args){return api('/rest/v1/rpc/'+name,{method:'POST',body:JSON.stringify(args)})}
const costDashboard=createTextileCostDashboard({state,render,saveProvision:async provision=>{
 const payload={...provision,organization_id:state.org};
 await api('/rest/v1/fabric_manual_provisions?on_conflict=id',{method:'POST',
  headers:{Prefer:'resolution=ignore-duplicates,return=minimal'},body:JSON.stringify(payload)});
 const [saved]=await api('/rest/v1/fabric_manual_provisions?select=*&organization_id=eq.'+state.org+'&id=eq.'+provision.id);
 if(!saved||['month','supplier_label','description','amount_cents'].some(key=>String(saved[key])!==String(payload[key])))throw Error('Não foi possível conferir o lançamento salvo.');
 state.manualProvisions=[...(state.manualProvisions||[]).filter(row=>row.id!==saved.id),saved];
}});
const workbookImport=createFabricWorkbookImport({rpc,getOrganization:()=>state.org});
const factionDesk=createFactionDesk({rpc,getOrganization:()=>state.org,getInboxOrganization:()=>state.isFactionAdmin?state.org:null,getItems:()=>state.items.flatMap(item=>{const order=state.orders.find(o=>o.id===item.order_id);return order&&!['CANCELADA','CONCLUIDA'].includes(order.status)?[{...item,number:order.order_number}]:[]})});
async function init(){
 await window.GAO_AUTH_READY;state.session=window.GAO_AUTH_SESSION;
 if(!state.session?.access_token)throw Error('Sessão do Portal não encontrada.');
 const user=state.session.user?.id;if(!user)throw Error('Usuário da sessão não identificado.');
 const m=await api('/rest/v1/memberships?select=organization_id,role_name,organizations!inner(kind,active)&profile_id=eq.'+encodeURIComponent(user)+'&active=eq.true');
 const org=(m||[]).find(x=>x.organizations?.active&&x.organizations?.kind==='gao');
 if(!org)throw Error('Sua conta não possui vínculo ativo com a organização GAO.');
 state.org=org.organization_id;
 state.isFactionAdmin=org.role_name==='Administrador Geral';
 state.canViewInventory=await rpc('fabric_user_has_permission',{p_organization_id:state.org,p_permission_code:'textiles.inventory.view'});
 state.canOperateFaction=await rpc('fabric_user_has_permission',{p_organization_id:state.org,p_permission_code:'textiles.production.manage'});
 state.canReserveFaction=state.canOperateFaction&&!state.canViewInventory&&
  await rpc('fabric_user_has_permission',{p_organization_id:state.org,p_permission_code:'textiles.production.reserve'}).catch(()=>false);
 state.canManagePurchases=await rpc('fabric_user_has_permission',{p_organization_id:state.org,p_permission_code:'textiles.inventory.manage'}).catch(()=>false);
 state.canEnterInvoice=await rpc('fabric_user_has_permission',{p_organization_id:state.org,p_permission_code:'textiles.inventory.receive'}).catch(()=>false);
 await reload();
}
async function reload(){
 const tables=[
  ['fabric_catalog','created_at'],['fabric_suppliers','created_at'],['fabric_product_recipes','created_at'],['fabric_consumption_references','source_date'],['fabric_product_cost_references','source_row'],
  ['fabric_lots','created_at'],['fabric_production_orders','created_at'],
  ['fabric_production_order_items','created_at'],['fabric_stock_movements','created_at'],['fabric_faction_returns','returned_at'],['fabric_purchase_orders','ordered_date'],['fabric_purchase_order_items','created_at'],['fabric_purchase_order_receipts','received_at'],['fabric_catalog_aliases','updated_at'],['fabric_lot_inspections','inspected_at'],['fabric_faction_tracking','source_row'],['fabric_cut_batches','created_at'],['fabric_material_links','updated_at'],['fabric_standards','code'],['fabric_tracking_reconciliations','updated_at'],['linen_ready_orders','created_at'],['linen_ready_receipts','created_at'],['fabric_cut_enfestos','created_at']
 ];
 const [fabric,suppliers,recipes,consumptionReferences,costReferences,lots,orders,items,moves,returns,purchaseOrders,purchaseItems,purchaseReceipts,aliases,inspections,tracking,cuts,materialLinks,standards,reconciliations,pieceOrders,pieceReceipts,enfestos]=await Promise.all(tables.map(([table,order])=>loadTable(table,order)));
 Object.assign(state,{fabric,suppliers,recipes,consumptionReferences,costReferences,lots,orders,items,moves,returns,purchaseOrders,purchaseItems,purchaseReceipts,aliases,inspections,tracking,cuts,materialLinks,standards,reconciliations,pieceOrders,pieceReceipts,enfestos});
 state.factionCatalogError=false;
 if(state.canViewInventory===false&&state.canOperateFaction){
  try{
   const catalog=await rpc('fabric_faction_operational_catalog',{p_org:state.org});
   Object.assign(state,{fabric:catalog.fabric,recipes:catalog.recipes,standards:catalog.standards});
  }catch{state.factionCatalogError=true;}
 }
 try{state.cutPlans=await loadTable('fabric_faction_cut_plans','created_at');state.cutPlansError=false;}
 catch{state.cutPlans=[];state.cutPlansError=true;}
 try{state.deliveryDocuments=await loadTable('fabric_faction_delivery_documents','created_at');state.deliveryDocumentsError=false;}catch{state.deliveryDocuments=[];state.deliveryDocumentsError=true;}
 state.snapshot=window.GAO_LINEN_NEED_SNAPSHOT||state.snapshot||[];
 try{
  state.factionCounts=await api('/rest/v1/fabric_faction_stock_counts?select=source_key,line_no,reported_on,counted_on,material,supplier_or_brand,width_m,reported_m,physical_m&organization_id=eq.'+state.org+'&order=reported_on.desc,source_key.desc,line_no.asc');
  state.factionCountsError=false;
 }catch{
  state.factionCounts=[];state.factionCountsError=true;
 }
 if(state.canViewInventory){
  try{
   state.supplierProvisions=await loadTable('fabric_supplier_monthly_provisions','month.desc,supplier_label',false);
   state.supplierProvisionsError=false;
  }catch{state.supplierProvisions=[];state.supplierProvisionsError=true;}
  try{
   state.manualProvisions=await loadTable('fabric_manual_provisions','month');
   state.manualProvisionsError=false;
  }catch{state.manualProvisions=[];state.manualProvisionsError=true;}
 }
 try{
  state.budgets=await api('/rest/v1/fabric_monthly_budgets?select=month,ceiling_brl&organization_id=eq.'+state.org+'&order=month.desc');
  state.budgetError=false;
 }catch{state.budgetError=true;}
 try{
  state.paymentSchedule=await loadTable('fabric_payment_schedule','source_key',false);
  state.paymentScheduleError=false;
 }catch{state.paymentSchedule=[];state.paymentScheduleError=true;}
 try{state.forecastPreferences=await loadTable('fabric_faction_forecast_preferences','product_reference',false);state.forecastPreferencesError=false;}
 catch{state.forecastPreferences=[];state.forecastPreferencesError=true;}
 state.factionStock=null;
 state.factionStockError=false;
 if(state.canViewInventory===false&&state.canOperateFaction){
  try{state.factionStock=await rpc('fabric_faction_available_fabric',{p_org:state.org});}
  catch{state.factionStockError=true;}
 }
 try{state.factionInventories=await loadTable('fabric_faction_inventories','recorded_at');state.factionInventoryError=false;}
 catch{state.factionInventories=[];state.factionInventoryError=true;}
 state.factionReservationStock=null;
 if(state.canReserveFaction){
  state.factionReservationStock=await rpc('fabric_faction_reservation_stock',{p_org:state.org});
  state.lots=state.factionReservationStock.lots;
  state.moves=state.factionReservationStock.moves;
 }
 state.factionReconciledLots=new Set();
 if(state.canOperateFaction&&(state.canReserveFaction||state.canViewInventory)){
  const confirmations=await loadTable('fabric_faction_reconciled_lots','confirmed_at');
  state.factionReconciledLots=new Set(confirmations.map(row=>row.lot_id));
 }
 state.factionOpeningLots=state.canViewInventory||state.canReserveFaction?
  await loadTable('fabric_faction_opening_lots','activated_at',false):[];
 window.GAO_FACTION_CAN_SEND=state.canViewInventory&&state.canOperateFaction;
 if(state.canViewInventory){
  try{
   const rows=await rpc('fabric_faction_dispatch_summary',{p_org:state.org});
   window.GAO_FACTION_DISPATCH_SUMMARY=new Map(rows.map(row=>[row.reference,row]));
  }catch{window.GAO_FACTION_DISPATCH_SUMMARY=null;}
  window.dispatchEvent(new Event('gao-faction-dispatch-summary'));
 }
 state.loaded=true;
}
async function reloadFactionReservations(){
 const [inventory,plans,orders,items]=await Promise.all([
  state.canReserveFaction?rpc('fabric_faction_reservation_stock',{p_org:state.org}):
   Promise.all([loadTable('fabric_lots','created_at'),loadTable('fabric_stock_movements','created_at')]).then(([lots,moves])=>({lots,moves})),
  loadTable('fabric_faction_cut_plans','created_at'),
  loadTable('fabric_production_orders','created_at'),
  loadTable('fabric_production_order_items','created_at')
 ]);
 if(state.canReserveFaction)state.factionReservationStock=inventory;
 Object.assign(state,{lots:inventory.lots,moves:inventory.moves,cutPlans:plans,cutPlansError:false,orders,items});
}
async function loadTable(table,order,hasId=true){
 const rows=[],limit=500;
 for(let offset=0;;offset+=limit){
  const page=await api('/rest/v1/'+table+'?select=*&organization_id=eq.'+state.org+'&order='+order+'.desc'+(hasId?',id.desc':'')+'&limit='+limit+'&offset='+offset);
  rows.push(...page);
  if(page.length<limit)return rows;
 }
}
function forecastIncluded(reference){
 return !(state.forecastPreferences||[]).some(row=>!row.include_in_forecast&&row.product_reference===String(reference??'').trim());
}
function buyingSnapshot(){
 const snapshot=(window.GAO_LINEN_NEED_SNAPSHOT||[]).filter(row=>forecastIncluded(row.produtoId||row.produtoNome));
 if(!state.loaded)return snapshot.map(row=>({...row,coverageReady:false}));
 const coverage=buildPendingProductionCoverage(state);
 const cutoff=Date.parse(window.GAO_LINEN_SOURCE_UPDATED_AT||'');
 const afterPosition=(date,row)=>Number.isFinite(cutoff)&&Date.parse(date)>cutoff&&(!row.asOf||String(date).slice(0,10)>=row.asOf);
 return applyPendingProductionCoverage(snapshot.map(row=>({...row,compraSugerida:row.necessidade})),coverage).map(row=>{
  const matches=record=>record.product_reference?String(record.product_reference)===String(row.produtoId||row.produtoNome):compactDimensionKey(record.product_name)===compactDimensionKey(row.produtoNome);
  const itemIds=new Set(state.items.filter(matches).map(i=>i.id));
  const receivedAfterSnapshot=state.returns.filter(r=>itemIds.has(r.order_item_id)&&afterPosition(r.returned_at,row)).reduce((sum,r)=>sum+n(r.accepted_pieces),0);
  return {...row,coverageReady:true,receivedAfterSnapshot};
 });
}
function currentFactionCount(){
 const latest=state.factionCounts[0];
 return latest?state.factionCounts.filter(row=>row.source_key===latest.source_key):[];
}
function physicalFactionMeters(fabric,inventoryLines){
 const approvedCode=fabric.standard_link_approved?state.standards.find(row=>row.id===fabric.standard_id)?.code:null;
 const match={
  'GAO-TEC-001':['Santista','Azul claro'],
  'GAO-TEC-003':['Cedro','Vermelho'],
  'GAO-TEC-004':['Santista','Azul P53'],
  'GAO-TEC-006':['Cedro','Amarelo']
 }[approvedCode];
 const normalize=value=>String(value??'').trim().toLocaleLowerCase('pt-BR');
 if(!inventoryLines&&state.factionOpeningLots?.some(line=>fabricMatches(line.fabric_id,fabric.id)))return 0;
 const counts=inventoryLines??state.factionInventories?.[0]?.lines??currentFactionCount();
 const rows=match?counts.filter(row=>row.physical_m!=null&&
  normalize(row.supplier_or_brand)===normalize(match[0])&&normalize(row.material)===normalize(match[1])):[];
 return inventoryLines&&!rows.length?null:rows.reduce((sum,row)=>sum+n(row.physical_m),0);
}
function liveBalances(mode='planning'){
 const opening=state.factionOpeningLots||[];
 const cutoff=opening[0]?.counted_on||(state.factionReservationStock?state.factionReservationStock.cutoff:
  state.factionCounts[0]?.counted_on||state.factionCounts[0]?.reported_on);
 if(!opening.length&&!state.factionReservationStock&&state.factionCountsError)return [];
 return state.lots.filter(l=>{
  const included=!cutoff||l.received_date>cutoff;
  const confirmed=!state.factionInventories?.length&&state.factionReconciledLots?.has(l.id);
  if(mode==='confirm')return !state.factionInventories?.length&&!included&&!confirmed;
  return included||opening.some(row=>row.lot_id===l.id)||mode==='cut'&&confirmed;
 }).map(l=>{const ms=state.moves.filter(m=>m.lot_id===l.id);return {...l,onhand:ms.reduce((a,m)=>a+n(m.stock_delta_m),0),reserved:ms.reduce((a,m)=>a+n(m.reserved_delta_m),0)}})
}
function orderStats(item){
 const ms=state.moves.filter(m=>m.order_item_id===item.id&&m.movement_type==='ENVIO_FACCAO');
 const issued=ms.reduce((a,m)=>a+n(m.quantity_m),0),fabricCost=ms.reduce((a,m)=>a+n(m.quantity_m)*n(m.unit_cost_per_m),0);
 const rs=state.returns.filter(r=>r.order_item_id===item.id),accepted=rs.reduce((a,r)=>a+n(r.accepted_pieces),0),rejected=rs.reduce((a,r)=>a+n(r.rejected_pieces),0);
 const returned=rs.reduce((a,r)=>a+n(r.returned_m),0),faction=rs.reduce((a,r)=>a+n(r.faction_cost_amount),0),extras=rs.reduce((a,r)=>a+n(r.extras_cost_amount),0);
 const returnCost=rs.reduce((a,r)=>a+n(r.returned_m)*n(state.lots.find(l=>l.id===r.lot_id)?.effective_price_per_m),0);
 const cuts=state.cuts.filter(c=>c.order_item_id===item.id),produced=cuts.length?cuts.reduce((a,c)=>a+n(c.produced_pieces),0):accepted+rejected;
 const theoretical=produced*n(item.consumption_m_per_piece),loss=Math.max(0,issued-returned-theoretical);
 const usedFabricCost=Math.max(0,fabricCost-returnCost),unitCost=issued?fabricCost/issued:0;
 const totalCost=usedFabricCost+faction+extras;
 return {issued,accepted,rejected,returned,faction,extras,theoretical,loss,lossCost:loss*unitCost,unit:accepted?totalCost/accepted:null,remaining:Math.max(0,n(item.ordered_pieces)-accepted-rejected)};
}
const overviewStyle=document.createElement('style');
overviewStyle.textContent='.fw-faction-tabs button[aria-pressed=true]{background:#156799;color:white}.fw-faction-tabs{margin-block:12px}.fw-faction-toolbar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}.fw-faction-heading{background:#edf6fc;border:1px solid #d5e2ef;border-radius:12px;padding:16px;margin:10px 0}.fw-faction-heading h3,.fw-faction-toolbar h3{margin:0}.fw-faction-heading p{margin:6px 0 0}.fw-faction-page .fw-panel summary{cursor:pointer}.fw-faction-page td input[type=number]{width:7rem;min-width:0}.fw-faction-page td input[type=checkbox],.fw-faction-page th input[type=checkbox]{width:1.25rem;min-width:0;height:1.25rem}.fw-faction-page .fw-table-scroll{max-width:100%}.fw-faction-page .fw-toolbar button,.fw-faction-page table button{min-height:40px}.fw-faction-page td button{margin-top:4px}@media(max-width:600px){.fw-faction-tabs button{flex:1 1 100%;min-height:44px}}.fw-budget-link{display:block;text-decoration:none}.fw-budget-link:hover,.fw-budget-link:focus-visible{border-color:#8ad3ff;text-decoration:underline}.fw-overview-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(180px,100%),1fr));gap:12px;margin:14px 0}.fw-overview-metric{background:#1b2533;color:#edf4ff;border:1px solid #35475e;border-radius:11px;padding:14px;min-width:0}.fw-overview-metric span,.fw-overview-metric small{display:block;color:#b8c9dc}.fw-overview-metric strong{display:block;margin:6px 0;font-size:clamp(17px,2vw,23px);overflow-wrap:anywhere}.fw-purchase-orders .fw-exclude-po{background:#fff3f3;color:#a12929;border:1px solid #e9b8b8;margin:8px 0 0;padding:6px 10px}.fw-purchase-orders .fw-exclude-po:hover{background:#ffe3e3}.fw-purchase-stages{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(180px,100%),1fr));gap:12px;margin:12px 0}.fw-purchase-stages button{background:#f2f7fc;color:#123c61;border:1px solid #bdd3e8;border-radius:10px;text-align:left;padding:14px}.fw-purchase-stages button[aria-pressed=true],.fw-purchase-stages button:hover{border-color:#2674ae;background:#dceefa}.fw-purchase-stages button span,.fw-purchase-stages button strong,.fw-purchase-stages button small{display:block}.fw-purchase-stages strong{font-size:20px;margin:5px 0}.fw-purchase-orders [hidden],.fw-purchase-orders[data-purchase-stage=incoming] [data-fw-purchase-product][data-pending=false]{display:none!important}.fw-shell>.fw-head{gap:12px;flex-wrap:wrap}.fw-shell>.fw-head>div{min-width:0}.fw-shell>.fw-panel{max-width:100%;min-width:0}';
document.head.appendChild(overviewStyle);
function overviewView(){
 const metric=(label,value,note)=>'<article class="fw-overview-metric"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong><small>'+esc(note)+'</small></article>';
 const pending=state.loaded?'Sem lançamento':'Aguardando dados';
 const open=state.orders.filter(o=>!['CANCELADA','CONCLUIDA'].includes(o.status));
 const physical=currentFactionCount().filter(row=>row.physical_m!=null);
 const registered=physical.length?br(physical.reduce((sum,row)=>sum+n(row.physical_m),0),3)+' m':pending;
 const ready=state.loaded&&buyingSnapshot().some(row=>row.coverageReady===true);
 const orderValue=state.loaded?String(open.length):'Aguardando dados';
 return '<div class="fw-overview-grid">'+[
  metric('Necessidade de fabricação',ready?'Disponível para consulta':pending,'Consultar por peça e tamanho'),
  metric('Estoque físico na facção',registered,'Última posição informada'),
  metric('Ordens abertas',orderValue,'Ordens ainda em andamento'),
  metric('Custos e perdas',state.loaded&&state.returns.length?'Disponíveis por ordem':'Sem apuração','Conforme as entregas conferidas')
 ].join('')+'</div><div class="fw-panel"><h3>Fluxo de trabalho</h3><div class="fw-tabs"><button type="button" data-fw-tab="buying">Necessidades</button><button type="button" data-fw-tab="purchases">Compras</button><button type="button" data-fw-tab="stock">Estoques</button><button type="button" data-fw-tab="production">Produção</button><button type="button" data-fw-tab="cost">Custos</button></div></div><div class="fw-panel"><h3>Conferência da planilha</h3><p>Confira as fichas, as larguras e as referências antes de usar os dados no planejamento.</p><button type="button" data-fw-tab="workbook">Abrir importação</button></div>';
}
function render(){
 const host=document.querySelector('#gao-fabric-flow');if(!host)return;host.hidden=!state.mode;
 if(state.canViewInventory===false&&state.canOperateFaction){
  if(!(state.tab==='receipt'&&state.canEnterInvoice))state.tab='faction-desk';
  state.mode=true;host.hidden=false;
 }
 const formerPurchases=host.querySelector('.fw-purchase-orders');
 const previousPurchaseStage=formerPurchases?.dataset.purchaseStage;
 const purchaseSearch=formerPurchases?.querySelector('[data-fw-purchase-search]')?.value;
 const expanded=[...host.querySelectorAll('details[data-fw-detail-key][open]')].map(d=>d.dataset.fwDetailKey);
 const shortcuts={
  buying:[['material-need','Necessidade de compra de tecido']],
  purchases:[['material-need','Necessidade de compra'],['receipt','Receber nota fiscal'],['suppliers','Fornecedores']],
  stock:[['receipt','Receber nota fiscal'],['lots','Lotes recebidos'],['quality','Qualidade de tecidos']],
  catalog:[['recipes','Fichas técnicas'],['suppliers','Fornecedores']]
 };
 const quickLinks=(shortcuts[state.tab]||[]).map(([id,label])=>'<button type="button" data-fw-tab="'+id+'">'+label+'</button>').join('');
 const body=state.tab==='receipt'&&state.canEnterInvoice&&!state.canManagePurchases?factionInvoiceEntry():state.tab==='overview'?overviewView():state.tab==='faction-desk'?factionWorkflow.view():state.tab==='workbook'?workbookImport.view():state.tab==='buying'?buying.view():state.tab==='material-need'?materialCoverageView():state.tab==='production'||state.tab==='demand'?demandView()+productionView()+trackingView():['stock','purchases','receipt','lots'].includes(state.tab)?(state.tab==='stock'?factionStockPosition():'')+stockPanels(state.tab):state.tab==='suppliers'?stockPanels('suppliers'):state.tab==='catalog'?forecastProductMatrix()+standardsManagementView()+'<details class="fw-panel"><summary>Referências comerciais e códigos de NF</summary>'+stockPanels('catalog')+'</details>'+recipeView():state.tab==='quality'?qualityView():state.tab==='recipes'?recipeView():costView();
 host.innerHTML='<section class="fw-shell"><header class="fw-head"><div><small>ENXOVAL • PRODUÇÃO TÊXTIL</small><h2>'+esc(({overview:'Gestão de Tecidos e Produção de Enxoval',buying:'Necessidades','material-need':'Necessidade de compra de tecido',stock:'Estoque de tecidos',purchases:'Pedidos de compra',receipt:'Receber nota fiscal',lots:'Lotes recebidos',catalog:'Padronização de produtos',suppliers:'Fornecedores',quality:'Qualidade de tecidos',production:'Produção e facção',cost:'Custos e orçamento',workbook:'Gestão de Tecidos e Produção de Enxoval','faction-desk':'Portal da facção'})[state.tab]||'Produção têxtil')+'</h2><p>'+esc(({overview:'Planejamento, compras, estoque e ordens da facção.',buying:'Necessidade, estoque, corte/facção e compras no mesmo lugar.','material-need':'Quanto tecido falta comprar, em metros, descontando estoque e compras a receber.',stock:'Saldo disponível e reservado de cada tecido.',purchases:'Pedidos em andamento, entregas previstas e histórico.',receipt:'Importe o XML ou registre o material recebido.',lots:'Consulte os lotes e a avaliação por nota fiscal.'})[state.tab]||'Demanda ligada a estoque, produção e custo real.')+'</p></div><div class="fw-tabs">'+(state.tab==='overview'||state.canViewInventory===false?'':'<button type="button" data-fw-back>← Voltar</button>')+'<button type="button" data-fw-refresh>Atualizar dados</button></div></header>'+(state.error?'<div class="fw-error">'+esc(state.error)+'</div>':'')+(state.busy?'<div class="fw-note">Salvando no banco…</div>':'')+(state.notice?'<div class="fw-note" role="status">'+esc(state.notice)+'</div>':'')+(quickLinks?'<div class="fw-tabs" aria-label="Atalhos do módulo">'+quickLinks+'</div>':'')+body+'</section>';
 for(const d of host.querySelectorAll('details[data-fw-detail-key]'))if(expanded.includes(d.dataset.fwDetailKey))d.open=true;
 const purchasePanel=host.querySelector('.fw-purchase-orders');
 if(purchasePanel){
  purchasePanel.querySelector('[data-fw-purchase-search]').value=purchaseSearch||'';
  purchaseStage(purchasePanel,previousPurchaseStage||'ordered');
 }
 for(const dialog of document.querySelectorAll('[data-fw-po-dialog][open]')){
  if(formerPurchases&&dialog.purchaseRoot===formerPurchases)dialog.purchaseRoot=purchasePanel;
 }
 buying.restore(host);
 if(state.tab==='workbook')workbookImport.bind(host);
 if(state.tab==='faction-desk')factionWorkflow.bind(host);
 if(state.tab==='cost')costDashboard.bind(host);
}
function materialLinkInfo(code){
 const link=state.materialLinks.find(l=>l.product_reference===String(code));
 if(!link)return null;
 const source=state.consumptionReferences.find(c=>c.id===link.consumption_reference_id);
 return source?{...link,source,consumption:n(source.consumption_m_per_piece)}:null;
}
const RECIPE_UNIT_DEFAULTS=Object.freeze({rfid:1.98,label:0.22});
function recipeCostValues(row){
 return {cost_reference_id:row.id,faction_cost_per_piece:row.faction_cost_per_piece??'',label_cost_per_piece:RECIPE_UNIT_DEFAULTS.label,rfid_cost_per_piece:RECIPE_UNIT_DEFAULTS.rfid,manual_extras_per_piece:row.source_block==='VARIANTES'?0:row.extras_cost_per_piece??''};
}
function applyRecipeCost(form,row){
 for(const [key,value] of Object.entries(recipeCostValues(row))){const input=form.elements.namedItem(key);if(input)input.value=value;}
 const note=form.querySelector('[data-fw-default-cost-note]');if(note)note.textContent='Padrão aplicado: '+row.source_sheet+' • linha '+row.source_row+'. Padrão GAO: RFID R$ 1,98 e etiqueta R$ 0,22. Os valores podem ser ajustados.';
}
function fillMaterialLink(code,targetForm=null){
 const link=materialLinkInfo(code),form=targetForm||document.querySelector('form[data-fw-form="recipe"]');if(!form)return;if(!link){const row=(window.GAO_LINEN_NEED_SNAPSHOT||[]).find(r=>String(r.produtoId||r.produtoNome)===String(code));if(row){form.elements.namedItem('product_reference').value=String(code);form.elements.namedItem('product_name').value=row.produtoNome;form.elements.namedItem('label_cost_per_piece').value=RECIPE_UNIT_DEFAULTS.label;form.elements.namedItem('rfid_cost_per_piece').value=RECIPE_UNIT_DEFAULTS.rfid;}return;}
 form.reset();form.elements.namedItem('label_cost_per_piece').value=RECIPE_UNIT_DEFAULTS.label;form.elements.namedItem('rfid_cost_per_piece').value=RECIPE_UNIT_DEFAULTS.rfid;for(const [key,value] of Object.entries({product_reference:link.product_reference,product_name:link.product_name,consumption_m_per_piece:link.consumption,fabric_id:link.fabric_id||'',cost_reference_id:link.cost_reference_id||''})){const input=form.elements.namedItem(key);if(input)input.value=value;}
 const cost=state.costReferences.find(c=>c.id===link.cost_reference_id);
 if(cost)applyRecipeCost(form,cost);
 const note=form.querySelector('[data-fw-consumption-note]');if(note)note.textContent='Consumo vinculado: '+link.consumption+' m/peça • '+link.source.source_sheet+' • linha '+link.source.source_row+'. '+link.resolution_note;
 if(!targetForm)form.scrollIntoView({behavior:'smooth',block:'center'});form.elements.namedItem('fabric_id').focus();
}
let recipeDialog=null,recipeDialogOrigin=null,recipeDialogScroll=0,recipeDialogSaved=null;
style.textContent+='[data-fw-recipe-dialog] .fw-field input,[data-fw-recipe-dialog] .fw-field select{box-sizing:border-box}[data-fw-recipe-dialog] form .fw-recipe-active{flex-basis:100%;display:flex;flex-direction:row;align-items:center;gap:8px}[data-fw-recipe-dialog] .fw-recipe-active input{width:auto;min-width:0}';
function closeRecipeDialog(){
 if(!recipeDialog||recipeDialog.dataset.saving==='true')return;
 const dialog=recipeDialog;recipeDialog=null;recipeDialogSaved=null;if(dialog.open)dialog.close();dialog.remove();
 recipeDialogOrigin?.focus?.({preventScroll:true});window.scrollTo({top:recipeDialogScroll,behavior:'instant'});recipeDialogOrigin=null;
}
const recipeSearchKey=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/VERMELHA/g,'VERMELHO').replace(/[^A-Z0-9]+/g,' ').replace(/\s+/g,' ').trim();
function recipeSourceChoices(kind,productName,query='',all=false,selected=''){
 const target=recipeSearchKey(productName),search=recipeSearchKey(query);
 const rows=kind==='cost'?state.costReferences.filter(r=>r.product_name):latestFabricConsumptionByVariant(state.consumptionReferences);
 return rows.filter(r=>{
  const name=recipeSearchKey(r.product_name),same=kind==='consumption'?name===target:target.startsWith(name)||name.startsWith(target)||(/^CALCA /.test(target)&&/^CALCA /.test(name))||(/^CAMISA /.test(target)&&!target.includes(' ML ')&&/^CAMISA /.test(name)&&!name.includes(' ML '));
  const value=kind==='cost'?r.id:r.variant_key;
  return value===selected||((all||same)&&(!search||recipeSearchKey([r.product_name,r.color_description,r.fabric_description,r.supplier_name,r.size,r.source_block].join(' ')).includes(search)));
 }).map(r=>({value:kind==='cost'?r.id:r.variant_key,label:kind==='cost'?[r.product_name,r.color_description,r.supplier_name,r.source_block==='MODELO_A'?'Base A':r.source_block==='MODELO_B'?'Base B':''].filter(Boolean).join(' • '):[r.product_name,recipeSearchKey(r.product_name).endsWith(recipeSearchKey(r.size))?'':r.size,r.color_description,br(r.consumption_m_per_piece,3)+' m/peça'].filter(Boolean).join(' • ')}));
}
function refreshRecipeSources(form){
 const name=form.elements.namedItem('product_name').value,query=form.querySelector('[data-fw-source-search]').value,all=form.querySelector('[data-fw-source-all]').checked;
 for(const [kind,selector] of [['cost','[data-fw-cost-source]'],['consumption','[data-fw-consumption-source]']]){
  const select=form.querySelector(selector),selected=select.value,choices=recipeSourceChoices(kind,name,query,all,selected);
  select.innerHTML='<option value="">'+(choices.length?'Escolher outra origem (opcional)':'Nenhuma fonte correspondente')+'</option>'+choices.map(c=>'<option value="'+esc(c.value)+'" '+(c.value===selected?'selected':'')+'>'+esc(c.label)+'</option>').join('');
 }
}
function simplifyRecipeDialog(form){
 const link=materialLinkInfo(form.elements.namedItem('product_reference').value);
 const cost=state.costReferences.find(c=>c.id===(form.elements.namedItem('cost_reference_id').value||link?.cost_reference_id));
 const advanced=document.createElement('details');advanced.className='fw-recipe-sources';
 advanced.innerHTML='<summary>Consultar ou alterar a fonte dos dados</summary><label class="fw-source-picker">Buscar na fonte<input type="search" data-fw-source-search placeholder="Nome, cor ou fornecedor"></label><label class="fw-all-sources"><input type="checkbox" data-fw-source-all> Mostrar outras peças da base</label>';
 const sourceNodes=[...form.querySelectorAll('.fw-source-picker,[data-fw-cost-note],[data-fw-consumption-note]')];sourceNodes.forEach(node=>advanced.appendChild(node));
 const submitButton=form.querySelector('button[type="submit"],button:not([type])');
 const defaults=document.createElement('div');defaults.className='fw-default-cost';defaults.innerHTML='<small data-fw-default-cost-note>'+esc(cost?(form.dataset.recipeId?'Valores salvos preservados. Padrão disponível: ':'Valores preenchidos da planilha: ')+cost.source_sheet+' • linha '+cost.source_row+'. RFID R$ 1,98 e etiqueta R$ 0,22.'+(cost.source_block==='VARIANTES'?' A fonte agrupa R$ '+br(cost.extras_cost_per_piece)+' em insumos; esse agregado não foi somado novamente.':''):'Sem padrão de custo inequívoco para esta peça; informe os valores ou consulte outra fonte.')+'</small>'+(cost&&form.dataset.recipeId?'<button type="button" data-fw-apply-cost="'+esc(cost.id)+'">Aplicar padrão da planilha</button>':'');if(form.dataset.recipeId)defaults.insertAdjacentHTML('beforeend','<button type="button" data-fw-unit-defaults>Aplicar RFID e etiqueta padrão</button>');submitButton.before(defaults,advanced);
 const summary=document.createElement('div');summary.className='fw-piece-summary';summary.innerHTML='<b>'+esc(form.elements.namedItem('product_name').value)+'</b><small>Código '+esc(form.elements.namedItem('product_reference').value)+'</small>';form.prepend(summary);
 for(const key of ['product_name','product_reference'])form.elements.namedItem(key).closest('label').hidden=true;
 // Keep the fabric and consumption together before optional costs and sources.
 const fabric=form.elements.namedItem('fabric_id').closest('label'),consumption=form.elements.namedItem('consumption_m_per_piece').closest('label');summary.after(fabric,consumption);
 refreshRecipeSources(form);
}
function openRecipeDialog(code,recipeId=null,origin=null,options={}){
 if(recipeDialog)return;
 const template=document.createElement('template');template.innerHTML=recipeView();const source=template.content.querySelector('form[data-fw-form="recipe"]');
 const dialog=document.createElement('dialog');dialog.className='fw-recipe-dialog';dialog.setAttribute('data-fw-recipe-dialog','');dialog.setAttribute('aria-labelledby','fw-recipe-dialog-title');
 dialog.innerHTML='<header class="fw-modal-head"><h2 id="fw-recipe-dialog-title">'+(recipeId?'Editar ficha técnica':'Conferir vínculo da peça')+'</h2><button type="button" data-fw-modal-close aria-label="Fechar janela">×</button></header><div class="fw-panel"><div class="fw-error" data-fw-modal-error role="alert" hidden></div>'+source.outerHTML+'</div>';
 const form=dialog.querySelector('form');form.insertAdjacentHTML('beforeend','<button type="button" data-fw-modal-close>Cancelar</button>');form.querySelector('button[type="submit"],button:not([type])').textContent='Salvar alterações';
 const labels={fabric_id:'Tecido padrão GAO',product_reference:'Código da peça',product_name:'Nome da peça',consumption_m_per_piece:'Consumo (m/peça)',faction_cost_per_piece:'Confecção (R$/peça)',label_cost_per_piece:'Etiqueta (R$/peça)',rfid_cost_per_piece:'RFID (R$/peça)',manual_extras_per_piece:'Outros insumos (R$/peça)'};
 for(const input of [...form.querySelectorAll('input,select')]){if(input.closest('label'))continue;const label=document.createElement('label');label.className='fw-field';label.textContent=labels[input.name]||input.getAttribute('aria-label')||input.name;input.before(label);label.appendChild(input);}
 document.body.appendChild(dialog);recipeDialog=dialog;recipeDialogOrigin=origin||document.activeElement;recipeDialogScroll=window.scrollY;
 if(recipeId){const r=state.recipes.find(x=>x.id===recipeId);if(!r){closeRecipeDialog();return;}
  form.dataset.recipeId=r.id;for(const key of ['product_reference','product_name','fabric_id','consumption_m_per_piece','faction_cost_per_piece','label_cost_per_piece','rfid_cost_per_piece','cost_reference_id']){const input=form.elements.namedItem(key);if(input)input.value=r[key]??'';}
  form.elements.namedItem('manual_extras_per_piece').value=Math.max(0,n(r.extras_cost_per_piece)-n(r.label_cost_per_piece)-n(r.rfid_cost_per_piece));
 }else fillMaterialLink(code,form);
 // The dispatch can contain a reference not yet present in the RFID snapshot.
 if(!recipeId&&code){form.elements.namedItem('product_reference').value=String(code);if(options.productName)form.elements.namedItem('product_name').value=options.productName;}
 if(options.allowStatus&&recipeId){
  const active=state.recipes.find(r=>r.id===recipeId)?.active;
  form.dataset.editActive='true';
  form.querySelector('button[type="submit"],button:not([type])').insertAdjacentHTML('beforebegin','<label class="fw-recipe-active"><input type="checkbox" name="active" '+(active?'checked':'')+'> Ficha ativa para novos pedidos</label>');
 }
 recipeDialogSaved=options.onSaved||null;
 form.elements.namedItem('product_reference').readOnly=true;
 simplifyRecipeDialog(form);
 dialog.addEventListener('cancel',e=>{e.preventDefault();closeRecipeDialog();});dialog.showModal();form.elements.namedItem('fabric_id').focus();
}
async function saveRecipeDialog(form){
 const dialog=form.closest('[data-fw-recipe-dialog]');if(dialog.dataset.saving==='true')return;
 dialog.dataset.saving='true';const error=dialog.querySelector('[data-fw-modal-error]');error.hidden=true;
 const buttons=[...dialog.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);
 try{const result=await submit(form);if(result?.[0]?.id)form.dataset.recipeId=result[0].id;await reload();render();const onSaved=recipeDialogSaved;dialog.dataset.saving='false';closeRecipeDialog();window.dispatchEvent(new Event('gao-production-updated'));onSaved?.();}
 catch(err){error.textContent=err.message||String(err);error.hidden=false;}
 finally{dialog.dataset.saving='false';buttons.forEach(b=>b.disabled=false);}
}
const demandDrafts=new Map();
function readyPieceCoverage(row){
 const orders=state.pieceOrders.filter(o=>o.product_reference===String(row.produtoId||row.produtoNome)),ids=new Set(orders.map(o=>o.id));
 const receipts=state.pieceReceipts.filter(r=>ids.has(r.order_id)&&!r.rfid_confirmed),review=receipts.some(r=>window.GAO_LINEN_SOURCE_UPDATED_AT&&new Date(window.GAO_LINEN_SOURCE_UPDATED_AT)>new Date(r.created_at));
 return {quantity:orders.filter(o=>o.status!=='CANCELADA').reduce((a,o)=>a+Math.max(0,n(o.ordered_pieces)-n(o.received_pieces)),0)+receipts.reduce((a,r)=>a+n(r.accepted_pieces),0),review};
}
function demandQuantity(row){
 const key=String(row.produtoId||row.produtoNome),raw=demandDrafts.has(key)?demandDrafts.get(key):Math.ceil(Math.max(0,n(row.pedidoReal)-readyPieceCoverage(row).quantity-n(row.receivedAfterSnapshot)));
 if(String(raw).trim()===''||!Number.isSafeInteger(Number(raw))||Number(raw)<0)throw Error('Informe uma quantidade inteira de peças, igual ou maior que zero.');
 return Number(raw);
}
function demandRequestedPieces(row){
 const quantity=demandQuantity(row);
 if(!quantity)throw Error('A quantidade selecionada está zerada. Desmarque a peça ou informe a quantidade para pedir.');
 return demandDrafts.has(String(row.produtoId||row.produtoNome))?quantity+n(row.pendingServiceOrders):n(row.needWithoutTracking??row.pedidoReal);
}
function demandView(showOrders=true){
 const snap=(window.GAO_LINEN_NEED_SNAPSHOT||state.snapshot||[]).filter(row=>forecastIncluded(row.produtoId||row.produtoNome));
 const balances=liveBalances();
 const pending=state.items.reduce((a,i)=>a+orderStats(i).remaining,0);
 const rows=snap.filter(x=>n(x.pedidoReal)>0).map(x=>{
  const rec=state.recipes.find(r=>r.active&&r.product_reference===String(x.produtoId||x.produtoNome));
  const link=materialLinkInfo(x.produtoId||x.produtoNome),consumption=n(rec?.consumption_m_per_piece)||link?.consumption||0;
  const cov=n(x.pendingTracking)+n(x.pendingServiceOrders);
  const missing=demandDrafts.has(String(x.produtoId||x.produtoNome))?Number(demandDrafts.get(String(x.produtoId||x.produtoNome))):Math.ceil(Math.max(0,n(x.pedidoReal)));
  const meters=missing*consumption;
  const bal=rec?balances.filter(b=>fabricMatches(b.fabric_id,rec.fabric_id)&&b.quality_status==='APROVADO').reduce((a,b)=>a+b.onhand-b.reserved,0):0;
  return '<tr><td><b>'+esc(x.produtoNome)+'</b><small>'+esc(x.produtoId||'sem código')+'</small></td><td>'+br(x.pedidoReal,0)+' pç</td><td>'+esc(consumption?br(consumption,3)+' m/peça'+(!rec?' • confirmar tecido':''):'Sem consumo vinculado')+'</td><td>'+br(cov,0)+' pç</td><td><div class="fw-demand-editor"><input type="number" min="0" step="1" inputmode="numeric" aria-label="Quantidade a pedir de '+esc(x.produtoNome)+'" data-fw-demand-quantity="'+esc(x.produtoId||x.produtoNome)+'" data-has-recipe="'+Boolean(consumption)+'" data-suggestion="'+Math.ceil(Math.max(0,n(x.pedidoReal)))+'" data-consumption="'+consumption+'" value="'+esc(Number.isFinite(missing)?missing:'')+'" ><button type="button" class="fw-demand-reset" aria-label="Restaurar sugestão de '+br(x.pedidoReal,0)+' peças" title="Voltar à sugestão: '+br(x.pedidoReal,0)+' peças" data-fw-demand-reset="'+esc(x.produtoId||x.produtoNome)+'" '+(missing===Math.ceil(Math.max(0,n(x.pedidoReal)))?'hidden':'')+'>↶</button></div></td><td data-fw-demand-meters>'+(consumption?br(meters,2)+' m':'Não calculado')+'</td><td>'+(rec?br(bal,2)+' m':'Tecido não vinculado')+'</td><td>'+(rec?'<input class="fw-check" type="checkbox" data-fw-demand="'+esc(x.produtoId||x.produtoNome)+'" checked>':link?'<button type="button" data-fw-link-recipe="'+esc(link.product_reference)+'">Vincular tecido</button>':'—')+'</td></tr>'
 }).join('');
 return '<div class="fw-cards"><article><small>Peças pedidas</small><b>'+br(snap.reduce((a,x)=>a+n(x.pedidoReal),0),0)+'</b></article><article><small>Peças em produção</small><b>'+br(pending,0)+'</b></article><article><small>Tecidos cadastrados</small><b>'+state.fabric.length+'</b></article></div><div class="fw-panel"><h3>Gerar ordem sem duplicar pedido de peça</h3><p>Ajuste a quantidade a pedir antes de gerar a OS. A sugestão já desconta os pedidos em andamento; o tecido estimado acompanha a quantidade escolhida. Itens sem ficha técnica podem ser ajustados, mas exigem a ficha para gerar a ordem.</p><div class="fw-table-scroll"><table><thead><tr><th>Peça</th><th>Necessidade</th><th>Consumo padrão</th><th>Já coberto</th><th>Quantidade a pedir</th><th>Tecido estimado</th><th>Saldo tecido</th><th>Incluir</th></tr></thead><tbody>'+ (rows||'<tr><td colspan="8">Sem demanda de peças carregada. Abra o painel de Enxoval e atualize a base RFID.</td></tr>')+'</tbody></table></div><button type="button" data-fw-create-order>Gerar ordem de facção para selecionados</button></div>'+(showOrders?'<div class="fw-panel"><h3>Ordens abertas</h3>'+ordersTable()+'</div>':'');
}
function ordersTable(showCut=true){const rows=state.items.map(i=>{const o=state.orders.find(x=>x.id===i.order_id),s=orderStats(i),shipments=state.moves.filter(m=>m.order_item_id===i.id&&m.movement_type==='ENVIO_FACCAO').sort((a,b)=>String(a.created_at).localeCompare(String(b.created_at))),sent=state.cuts.filter(c=>c.order_item_id===i.id&&c.sent_date).sort((a,b)=>a.sent_date.localeCompare(b.sent_date))[0],due=sent?sent.expected_date:state.cuts.some(c=>c.order_item_id===i.id)?'Corte concluído, aguardando envio':shipments.length?'Envio anterior: conferir prazo':'Aguardando corte',trace=shipments.map(m=>{const l=state.lots.find(l=>l.id===m.lot_id);return (l?.lot_code||m.lot_id)+' • NF '+(l?.invoice_number||'—')+' • '+br(m.quantity_m,3)+' m'}).join(' / '),needed=n(i.ordered_pieces)*n(i.consumption_m_per_piece),r=state.recipes.find(x=>x.id===i.recipe_id);return '<tr><td>OS '+esc(o?.order_number||'—')+' • '+esc(i.product_name)+'<small>Ref. '+esc(state.fabric.find(f=>f.id===i.fabric_id)?.color_reference||'—')+' • Q'+esc(state.fabric.find(f=>f.id===i.fabric_id)?.quality_code||'—')+'</small></td><td>'+br(i.ordered_pieces,0)+' pç</td><td>'+br(needed,2)+' m</td><td>'+br(s.issued,2)+' m enviados<small>'+esc(trace)+'</small><small>Previsão: '+esc(due)+'</small></td><td>'+br(s.accepted,0)+' aceitas / '+br(s.rejected,0)+' rejeitadas</td><td>'+(showCut&&r&&s.issued+0.0005<needed?'<a href="#os-cut-'+i.id+'">Registrar corte por lote</a>':'')+' <button type="button" data-fw-return="'+i.id+'">Lançar retorno</button></td></tr>'}).join('');return '<div class="fw-table-scroll"><table><thead><tr><th>OS / produto</th><th>Peças</th><th>Tecido previsto</th><th>Envio</th><th>Retorno</th><th>Ação</th></tr></thead><tbody>'+ (rows||'<tr><td colspan="6">Nenhuma OS gravada.</td></tr>')+'</tbody></table></div>'}
function poLineHtml(){return '<div data-fw-po-line class="fw-po-line"><label class="fw-field">Tecido padrão GAO<select data-fw-purchase-standard required>'+standardOptions()+'</select></label><label class="fw-field">Código / referência do fornecedor<select name="fabric_id" required><option value="">Escolha padrão e fornecedor</option></select></label><label class="fw-field">Quantidade (m)<input name="ordered_m" type="number" min=".001" step=".001" required></label><label class="fw-field">Preço previsto (R$/m)<input name="purchase_price_per_m" type="number" min="0" step=".0001" required></label><button type="button" data-fw-remove-po-line>Remover</button></div>';}

function isConfirmedPurchase(order){
 return order.status!=='CANCELADA'&&order.logistics_stage!=='COTACAO';
}
function purchaseStage(root,stage){
 root.dataset.purchaseStage=stage;
 root.querySelectorAll('[data-fw-purchase-stage]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.fwPurchaseStage===stage)));
 root.querySelector('[data-fw-shortages]').hidden=stage!=='need';
 root.querySelector('[data-fw-ordered]').hidden=stage==='need';
 root.querySelector('[data-fw-order-summary]').hidden=stage!=='ordered';
 const readyOrders=root.querySelector('[data-fw-ready-orders]');
 if(readyOrders)readyOrders.hidden=false;
 filterPurchaseRows(root);
}
function filterPurchaseRows(root){
 const stage=root.dataset.purchaseStage;
 const query=root.querySelector('[data-fw-purchase-search]').value.trim().toLocaleLowerCase('pt-BR');
 root.querySelectorAll('[data-fw-purchase-row]').forEach(row=>{
  row.hidden=row.hasAttribute('data-fw-purchase-excluded')||((stage==='incoming'||stage==='ordered')&&row.dataset.pending!=='true')||(stage==='history'&&row.dataset.pending==='true')||!row.dataset.search.includes(query);
 });
 const groups=purchaseGroups(root);
 root.querySelector('[data-fw-purchase-cards]').innerHTML=supplierCards(groups);
 root.querySelector('[data-fw-purchase-empty]').hidden=groups.length>0;
}
function purchaseGroups(root){
 return groupPurchaseCards([...root.querySelectorAll('[data-fw-purchase-row]:not([hidden])')].map(({dataset:d})=>({
  id:d.orderId,supplierId:d.supplierId,supplier:d.supplier,ordered:n(d.ordered),received:n(d.received),cancelled:d.cancelled==='true'
 })));
}
function canExcludePurchase(order,lines){
 return order.status==='ABERTA'&&lines.every(item=>n(item.received_m)===0&&!state.purchaseReceipts.some(receipt=>receipt.purchase_order_item_id===item.id));
}
async function excludePurchase(button){
 const order=state.purchaseOrders.find(row=>row.id===button.dataset.fwExcludePo);
 if(!order||state.busy||!canExcludePurchase(order,state.purchaseItems.filter(item=>item.purchase_order_id===order.id)))return;
 const supplier=state.suppliers.find(row=>row.id===order.supplier_id);
 if(!window.confirm('Excluir a OC '+order.order_number+' de '+(supplier?.trade_name||supplier?.legal_name||'Fornecedor')+'? O pedido será cancelado e ficará no histórico.'))return;
 const root=purchaseRoot(button),dialog=button.closest('[data-fw-po-dialog]');
 state.busy=true;button.disabled=true;
 if(dialog)dialog.dataset.saving='true';
 try{
  await rpc('fabric_cancel_purchase_order',{p_organization_id:state.org,p_order_id:order.id});
  await reload();
  refreshPurchaseWindows(root);
  dialog?.close();
 }catch(error){
  const message=dialog?.querySelector('[data-fw-po-error]')||root?.querySelector('[data-fw-exclude-error]');
  if(message){message.textContent=error.message||String(error);message.hidden=false;}
 }finally{state.busy=false;button.disabled=false;if(dialog)dialog.dataset.saving='false';}
}
function openPurchaseReport(button){
 const panel=purchaseRoot(button),dialog=button.closest('[data-fw-po-dialog]');
 const error=dialog?.querySelector('[data-fw-po-error]')||panel.querySelector('[data-fw-purchase-report-error]');
 error.hidden=true;
 const orderId=button.dataset.fwPurchaseReportOrder;
 const bySelection=button.hasAttribute('data-fw-issue-selected');
 const orderIds=bySelection?selectedSupplierOrders(dialog):undefined;
 const statusFilter=orderId||bySelection?'':panel.querySelector('[data-fw-report-status]').value;
 const bySupplier=button.dataset.fwPurchaseReport==='supplier';
 const supplierId=bySelection?dialog.dataset.recordId:bySupplier?panel.querySelector('[data-fw-report-supplier]').value:undefined;
 try{
  if(!state.loaded)throw Error('Aguarde o carregamento dos pedidos.');
  if(bySupplier&&!supplierId)throw Error('Selecione um fornecedor.');
  if(bySelection&&!orderIds.length)throw Error('Marque ao menos uma ordem de compra.');
  const logo=getComputedStyle(document.documentElement).getPropertyValue('--liquid-logo').match(/data:image\/(?:png|webp);base64,[A-Za-z0-9+/=]+/)?.[0];
  const order=state.purchaseOrders.find(item=>item.id===orderId);
  const supplier=state.suppliers.find(item=>item.id===supplierId);
  const name=order?'oc-'+order.order_number:supplier?'fornecedor-'+(supplier.trade_name||supplier.legal_name):'resumo-geral';
  const filename='gao-compras-'+name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9-]+/g,'-');
  openPurchaseReportWindow(renderPurchaseReport(state,{supplierId,orderId,orderIds,statusFilter,logo}),filename);
 }catch(err){error.textContent=err.message;error.hidden=false;}
}

function purchasePaymentFields(order={}){
 return '<label class="fw-field">Condição de pagamento<input name="payment_terms" maxlength="240" value="'+esc(order.payment_terms||'')+'" placeholder="Ex.: boleto parcelado"></label><label class="fw-field">Prazo de pagamento em dias<input name="payment_days" value="'+esc(order.payment_days?.join(' / ')||'')+'" placeholder="Ex.: 30 ou 30/60/90"></label>';
}
function purchasePaymentArgs(data){
 const value=String(data.payment_days??'').trim();
 const days=value?value.split(/[\/,]/).map(day=>day.trim()):[];
 if(days.some(day=>!/^\d+$/.test(day)||Number(day)>2147483647)){
  throw Error('Informe dias inteiros a partir de zero. Para parcelas, use 30/60/90.');
 }
 return {p_payment_terms:String(data.payment_terms??'').trim()||null,p_payment_days:days.length?days.map(Number):null};
}

function purchaseOrderView(readyOrders){
 readyOrders??=buying.readyOrdersHTML?.()||'';
 const plan=materialPurchasePlan();
 const partial=plan.unlinked.length>0;
 const unknown=!state.loaded||state.factionCountsError||plan.fabrics.some(row=>row.buy===null);
 const shortage=unknown?'Não apurado':br(plan.fabrics.reduce((sum,row)=>sum+n(row.buy),0),3)+' m';
 const confirmed=state.purchaseOrders.filter(order=>isConfirmedPurchase(order)&&['ABERTA','PARCIAL'].includes(order.status));
 const orderIds=new Set(confirmed.map(order=>order.id));
 const pending=state.purchaseItems.filter(item=>orderIds.has(item.purchase_order_id));
 const incoming=pending.reduce((sum,item)=>sum+Math.max(0,n(item.ordered_m)-n(item.received_m)),0);
 const pendingOrders=new Set(pending.filter(item=>n(item.ordered_m)-n(item.received_m)>0.0005).map(item=>item.purchase_order_id));
 const historyCount=state.purchaseOrders.length-pendingOrders.size;
 const card=(stage,label,value,note)=>'<button type="button" data-fw-purchase-stage="'+stage+'" aria-pressed="false"><span>'+label+'</span><strong>'+value+'</strong><small>'+note+'</small></button>';
 const stages='<div class="fw-purchase-stages">'+card('need','A pedir',shortage,partial?'Previsão parcial · há vínculos pendentes':'Necessidade líquida de compra')+card('ordered','Já pedido',state.loaded?br(pendingOrders.size,0)+' OC':'Aguardando dados','Ordens ainda em andamento')+card('incoming','Falta chegar',state.loaded?br(incoming,3)+' m':'Aguardando dados','Saldo das ordens confirmadas')+card('history','Histórico',state.loaded?br(historyCount,0)+' OC':'Aguardando dados','Recebidos e demais registros')+'</div>';
 const summarized=state.purchaseOrders.map(order=>({
  order,
  summary:summarizeFabricPurchaseOrder({
   orderStatus:order.status,
   items:state.purchaseItems.filter(item=>item.purchase_order_id===order.id),
   receipts:state.purchaseReceipts,
   lots:state.lots
  })
 }));
 const count=status=>summarized.filter(x=>x.summary.status===status).length;
 const inspectionCount=summarized.filter(x=>x.summary.lines.some(line=>line.quality==='PENDENTE')).length;
 const cards='<div class="fw-cards fw-po-summary"><article><small>Aguardando recebimento</small><b>'+count('ABERTA')+'</b></article><article><small>Recebimento parcial</small><b>'+count('PARCIAL')+'</b></article><article><small>Aguardando inspeção</small><b>'+inspectionCount+'</b></article><article><small>Liberado no estoque</small><b>'+count('LIBERADA')+'</b></article><article><small>Cancelado</small><b>'+count('CANCELADA')+'</b></article></div>';
 const rows=summarized.map(({order,summary})=>{
  const supplier=purchaseSupplier(order);
  const legalName=state.suppliers.find(item=>item.id===order.supplier_id)?.legal_name;
  const fabrics=purchaseLines(order.id).map(item=>state.fabric.find(fabric=>fabric.id===item.fabric_id));
  const search=[order.order_number,supplier,legalName,...fabrics.flatMap(fabric=>[fabric?.code,fabric?.name,fabric?.color,fabric?.color_reference])].join(' ').toLocaleLowerCase('pt-BR');
  return '<span data-fw-purchase-row data-fw-detail-key="oc-'+esc(order.id)+'" data-order-id="'+esc(order.id)+'" data-supplier-id="'+esc(order.supplier_id)+'" data-supplier="'+esc(supplier)+'" data-pending="'+pendingOrders.has(order.id)+'" data-search="'+esc(search)+'" data-ordered="'+summary.orderedMeters+'" data-received="'+summary.receivedMeters+'" data-cancelled="'+(order.status==='CANCELADA')+'"></span>';
 }).join('');
 const suppliersWithOrders=new Set(state.purchaseOrders.map(order=>order.supplier_id));
 const statusOptions=Object.entries(purchaseReportStatuses).map(([key,label])=>'<option value="'+esc(key)+'">'+esc(label)+'</option>').join('');
 const reportControls='<div class="fw-tabs" aria-label="Relatórios de compra"><label class="fw-field">Status do pedido<select data-fw-report-status>'+statusOptions+'</select></label><button type="button" data-fw-purchase-report="general">Resumo geral</button><label class="fw-field">Fornecedor do relatório<select data-fw-report-supplier><option value="">Selecione um fornecedor</option>'+state.suppliers.filter(supplier=>suppliersWithOrders.has(supplier.id)).map(supplier=>'<option value="'+esc(supplier.id)+'">'+esc(supplier.trade_name||supplier.legal_name)+'</option>').join('')+'</select></label><button type="button" data-fw-purchase-report="supplier">Relatório por fornecedor</button></div><p class="fw-error" data-fw-purchase-report-error role="alert" hidden></p>';
 const newOrder=state.canManagePurchases?'<div class="fw-tabs"><button type="button" data-fw-new-purchase>+ Novo pedido de compra</button></div>':'';
 return '<div class="fw-panel fw-purchase-orders"><h3>Compras de tecidos e produtos acabados</h3>'+newOrder+'<p data-fw-purchase-notice role="status" hidden></p><p class="fw-error" data-fw-exclude-error role="alert" hidden></p>'+reportControls+stages+(readyOrders?'<div data-fw-ready-orders>'+readyOrders+'</div>':'')+'<div data-fw-shortages hidden>'+materialCoverageView(true,plan)+'</div><div data-fw-ordered hidden><details class="fw-catalog-edit" data-fw-order-summary><summary>Resumo dos pedidos</summary>'+cards+'</details><label>Buscar pedido<input type="search" data-fw-purchase-search placeholder="Pedido, fornecedor, tecido ou cor"></label><div data-fw-purchase-meta hidden>'+rows+'</div><div class="fw-po-supplier-grid" data-fw-purchase-cards></div><p data-fw-purchase-empty hidden>Nenhum pedido para esta seleção.</p></div></div>';
}
const purchaseLogistics={COTACAO:'Cotação',CONFIRMADO:'Confirmado',EM_TRANSPORTE:'Em transporte'};
const purchaseDate=date=>date?String(date).slice(0,10).split('-').reverse().join('/'):'—';
const purchaseLabel=order=>(/^(DANFE|NF)\b/i.test(order.order_number)?'Compra importada · ':'OC ')+order.order_number;
const purchaseSupplier=order=>{
 const supplier=state.suppliers.find(item=>item.id===order.supplier_id);
 return supplier?.trade_name||supplier?.legal_name||'Fornecedor não identificado';
};
const purchaseLines=id=>state.purchaseItems.filter(item=>item.purchase_order_id===id);
const purchaseSummary=order=>summarizeFabricPurchaseOrder({orderStatus:order.status,items:purchaseLines(order.id),receipts:state.purchaseReceipts,lots:state.lots});
const purchaseReceipts=item=>state.purchaseReceipts.filter(receipt=>receipt.purchase_order_item_id===item.id);
const purchaseLineLocked=item=>n(item.received_m)>0||purchaseReceipts(item).length>0;
const purchasePopupError='<p class="fw-error" data-fw-po-error role="alert" hidden></p>';
const purchaseTable=(headers,rows)=>'<div class="fw-table-scroll"><table><thead><tr>'+headers.map(header=>'<th scope="col">'+header+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div>';
const purchaseButton=(attr,id,label)=>'<button type="button" '+attr+'="'+esc(id)+'">'+label+'</button>';

function purchaseRoot(source){
 return source?.closest('.fw-purchase-orders')||source?.closest('[data-fw-po-dialog]')?.purchaseRoot;
}
function purchasePopup(root,kind,id,title,body){
 const dialog=document.createElement('dialog');
 dialog.className='fw-recipe-dialog fw-po-popup';
 dialog.dataset.fwPoDialog=kind;
 dialog.dataset.recordId=id;
 dialog.purchaseRoot=root;
 const heading='fw-po-title-'+uid();
 dialog.setAttribute('aria-labelledby',heading);
 dialog.innerHTML='<header class="fw-modal-head"><h2 id="'+heading+'">'+esc(title)+'</h2><button type="button" data-fw-po-close aria-label="Fechar janela">Fechar</button></header><div class="fw-panel" data-fw-po-body>'+body+'</div>';
 dialog.addEventListener('cancel',event=>{if(dialog.dataset.saving==='true')event.preventDefault();});
 dialog.addEventListener('close',()=>dialog.remove());
 document.body.append(dialog);
 dialog.showModal();
 return dialog;
}
function purchaseSupplierBody(group,selected=new Set()){
 if(!group)return '<p>Nenhum pedido nesta seleção.</p>';
 const rows=group.orders.map(({id})=>{
  const order=state.purchaseOrders.find(row=>row.id===id);
  if(!order)return '';
  const summary=purchaseSummary(order);
  const logistics=purchaseLogistics[order.logistics_stage];
  const status=order.status!=='CANCELADA'&&order.logistics_stage==='COTACAO'?logistics:summary.label;
  return '<article class="fw-po-order-entry"><div><label class="fw-po-pick"><input type="checkbox" data-fw-select-po value="'+esc(id)+'"'+(selected.has(id)?' checked':'')+'>'+esc(purchaseLabel(order))+'</label><span class="fw-status">'+esc(status)+'</span><p>'+br(summary.orderedMeters,3)+' m pedidos · '+br(summary.receivedMeters,3)+' m recebidos</p><p>Previsão de entrega '+purchaseDate(order.expected_date)+'</p></div><div class="fw-po-actions">'+purchaseButton('data-fw-view-purchase',id,'Visualizar')+(state.canManagePurchases&&order.status!=='CANCELADA'?purchaseButton('data-fw-edit-purchase',id,'Editar pedido'):'')+'</div></article>';
 }).join('');
 if(!rows)return '<p>Nenhum pedido nesta seleção.</p>';
 return '<div class="fw-po-selection"><label><input type="checkbox" data-fw-select-all-po>Selecionar todas</label><span data-fw-po-count role="status">0 OCs selecionadas</span><button type="button" data-fw-issue-selected disabled>Emitir OCs selecionadas</button></div>'+purchasePopupError+'<div class="fw-po-order-list">'+rows+'</div>';
}
function selectedSupplierOrders(dialog){
 return [...dialog.querySelectorAll('[data-fw-select-po]:checked')].map(input=>input.value);
}
function updateSupplierSelection(dialog){
 const count=selectedSupplierOrders(dialog).length,total=dialog.querySelectorAll('[data-fw-select-po]').length;
 const selectAll=dialog.querySelector('[data-fw-select-all-po]');
 if(!selectAll)return;
 selectAll.checked=count===total;
 selectAll.indeterminate=count>0&&count<total;
 dialog.querySelector('[data-fw-po-count]').textContent=count===1?'1 OC selecionada':count+' OCs selecionadas';
 dialog.querySelector('[data-fw-issue-selected]').disabled=count===0;
}
function openPurchaseSupplier(button){
 const root=purchaseRoot(button);
 const group=purchaseGroups(root).find(item=>item.id===button.dataset.fwPurchaseSupplier);
 if(group)purchasePopup(root,'supplier',group.id,group.name,purchaseSupplierBody(group));
}
function purchasePaymentInvoices(order){
 const invoices=new Map();
 for(const item of purchaseLines(order.id)){
  for(const receipt of purchaseReceipts(item)){
   const lot=state.lots.find(row=>row.id===receipt.lot_id);
   const number=String(lot?.invoice_number||receipt.invoice_number||'').trim();
   const key=invoicePaymentKey(lot?.supplier_id||order.supplier_id,number);
   if(key)invoices.set(key,number);
  }
 }
 return invoices;
}
function purchaseSettlementView(order){
 const invoices=purchasePaymentInvoices(order);
 if(!invoices.size)return '<section class="fw-po-product"><h3>Baixa de pagamento</h3><p>A data efetiva fica disponível após vincular uma nota fiscal ao recebimento.</p></section>';
 if(state.paymentScheduleError)return '<p role="alert">Não foi possível carregar os pagamentos. Atualize os dados antes de registrar a baixa.</p>';
 return '<section class="fw-po-product"><h3>Baixa de pagamento</h3><p>Informe a data em que a NF foi quitada integralmente. Uma baixa vale para todos os lotes da mesma NF.</p>'+
  [...invoices].map(([key,number])=>{
   const date=state.paymentSchedule?.find(row=>row.source_key===key)?.paid_date;
   const summary='<b>NF '+esc(number)+'</b> · '+(date?'Paga em '+purchaseDate(date):'Sem baixa registrada');
   return state.canManagePurchases?'<form data-fw-settle-invoice data-source-key="'+esc(key)+'"><span>'+summary+'</span>'+
    '<label>Data efetiva do pagamento<input name="paid_date" type="date" max="'+localDay(new Date().toISOString())+'" value="'+esc(date||'')+'" required></label>'+
    '<button type="submit">'+(date?'Salvar data':'Registrar pagamento')+'</button></form>':'<p>'+summary+'</p>';
  }).join('')+'</section>';
}
function purchaseOrderBody(order){
 const items=purchaseLines(order.id),summary=purchaseSummary(order);
 const labels=[['Fornecedor',purchaseSupplier(order)],['Situação',summary.label],['Data do pedido',purchaseDate(order.ordered_date)],['Previsão de entrega',purchaseDate(order.expected_date)],['Condição de pagamento',order.payment_terms||'—'],['Prazo de pagamento',formatPurchasePaymentDays(order.payment_days)],['Acompanhamento',purchaseLogistics[order.logistics_stage]||'—'],['Transportadora',order.carrier||'—'],['Rastreio',order.tracking_code||'—'],['Observação',order.notes||'—']];
 const products=items.map(item=>{
  const fabric=state.fabric.find(row=>row.id===item.fabric_id);
  const line=summary.lines.find(row=>row.id===item.id);
  const pending=order.status==='CANCELADA'?0:Math.max(0,n(item.ordered_m)-n(item.received_m));
  const receipts=purchaseReceipts(item).map(receipt=>{
   const lot=state.lots.find(row=>row.id===receipt.lot_id);
   return '<tr><td>'+esc(receipt.invoice_number||lot?.invoice_number||'—')+'</td><td>'+esc(lot?.lot_code||'—')+'</td><td>'+purchaseDate(receipt.received_at)+'</td><td>'+br(receipt.quantity_received_m,3)+' m</td><td>'+(lot?'R$ '+br(lot.effective_price_per_m,4):'—')+'</td><td>'+esc(lot?.quality_status||'—')+'</td></tr>';
  }).join('');
  return '<section class="fw-po-product"><h3>'+esc(internalName(fabric))+'</h3><p>'+esc([fabric?.code,fabric?.name,fabric?.color_reference,fabric?.quality_code?'Q'+fabric.quality_code:''].filter(Boolean).join(' · '))+'</p><p>'+br(item.ordered_m,3)+' m pedidos · '+br(item.received_m,3)+' m recebidos · '+br(pending,3)+' m a receber · R$ '+br(item.purchase_price_per_m,4)+'/m</p><span class="fw-status">'+esc(line?.label||'Pendente')+'</span> '+(state.canManagePurchases&&pending>0.0005?purchaseButton('data-fw-receive-po-item',item.id,'Receber este produto'):'')+'<h4>Notas e lotes recebidos</h4>'+(receipts?purchaseTable(['Nota fiscal','Lote','Recebimento','Quantidade','Custo por metro','Qualidade'],receipts):'<p>Nenhum recebimento vinculado.</p>')+'</section>';
 }).join('');
 return '<dl class="fw-po-facts">'+labels.map(([label,value])=>'<div><dt>'+label+'</dt><dd>'+esc(value)+'</dd></div>').join('')+'</dl><div class="fw-po-actions">'+(state.canManagePurchases&&order.status!=='CANCELADA'?purchaseButton('data-fw-edit-purchase',order.id,'Editar pedido'):'')+purchaseButton('data-fw-purchase-report-order',order.id,'Relatório desta OC')+(state.canManagePurchases&&canExcludePurchase(order,items)?'<button class="fw-exclude-po" type="button" data-fw-exclude-po="'+esc(order.id)+'">Excluir pedido</button>':'')+'</div>'+purchasePopupError+purchaseSettlementView(order)+products;
}
function openPurchaseOrder(id,root){
 const order=state.purchaseOrders.find(row=>row.id===id);
 if(!order||!root)return;
 const dialog=purchasePopup(root,'order',id,purchaseLabel(order),purchaseOrderBody(order));
 dialog.addEventListener('submit',async event=>{
  const form=event.target;
  if(!form.matches('[data-fw-settle-invoice]'))return;
  event.preventDefault();
  if(dialog.dataset.saving==='true'||!state.canManagePurchases)return;
  const key=form.dataset.sourceKey,date=form.elements.paid_date.value;
  const current=state.purchaseOrders.find(row=>row.id===id);
  if(!current||!purchasePaymentInvoices(current).has(key)||!date||date>localDay(new Date().toISOString()))return;
  const error=dialog.querySelector('[data-fw-po-error]');
  const button=form.querySelector('button[type="submit"]');
  dialog.dataset.saving='true';
  button.disabled=true;
  error.hidden=true;
  try{
   await api('/rest/v1/fabric_payment_schedule?on_conflict=organization_id,source_key',{method:'POST',
    headers:{Prefer:'resolution=merge-duplicates,return=minimal'},
    body:JSON.stringify({organization_id:state.org,source_key:key,paid_date:date,updated_at:new Date().toISOString()})});
   state.paymentSchedule=await loadTable('fabric_payment_schedule','source_key',false);
   dialog.querySelector('[data-fw-po-body]').innerHTML=purchaseOrderBody(current);
   if(state.tab==='cost')render();
  }catch(err){error.textContent=err.message||String(err);error.hidden=false;}
  finally{dialog.dataset.saving='false';button.disabled=false;}
 });
}
function refreshPurchaseWindows(root,newOrderId){
 if(!root?.isConnected||!root.matches('.fw-purchase-orders')){render();return;}
 const stage=newOrderId?'ordered':root.dataset.purchaseStage,search=newOrderId?'':root.querySelector('[data-fw-purchase-search]').value;
 const reportSupplier=root.querySelector('[data-fw-report-supplier]').value;
 const metadata=root.querySelector('[data-fw-purchase-meta]');
 const allowed=metadata.querySelector('[data-fw-purchase-excluded]')
  ?new Set([...metadata.querySelectorAll('[data-fw-purchase-row]:not([data-fw-purchase-excluded])')].map(row=>row.dataset.orderId)):null;
 if(allowed&&newOrderId)allowed.add(newOrderId);
 const template=document.createElement('template');
 template.innerHTML=purchaseOrderView();
 const fresh=template.content.querySelector('.fw-purchase-orders');
 for(const selector of ['[data-fw-purchase-meta]','.fw-purchase-stages','[data-fw-order-summary]','[data-fw-shortages]','[data-fw-report-supplier]']){
  root.querySelector(selector).replaceWith(fresh.querySelector(selector));
 }
 if(allowed)root.querySelectorAll('[data-fw-purchase-row]').forEach(row=>row.toggleAttribute('data-fw-purchase-excluded',!allowed.has(row.dataset.orderId)));
 const supplierSelect=root.querySelector('[data-fw-report-supplier]');
 if([...supplierSelect.options].some(option=>option.value===reportSupplier))supplierSelect.value=reportSupplier;
 root.querySelector('[data-fw-purchase-search]').value=search;
 purchaseStage(root,stage||'ordered');
 for(const dialog of document.querySelectorAll('[data-fw-po-dialog][open]')){
  if(dialog.purchaseRoot!==root)continue;
  const id=dialog.dataset.recordId;
  const body=dialog.querySelector('[data-fw-po-body]');
  if(dialog.dataset.fwPoDialog==='supplier'){
   const selected=new Set(selectedSupplierOrders(dialog));
   body.innerHTML=purchaseSupplierBody(purchaseGroups(root).find(group=>group.id===id),selected);
   updateSupplierSelection(dialog);
  }
  if(dialog.dataset.fwPoDialog==='order'){
   const order=state.purchaseOrders.find(item=>item.id===id);
   if(!order)continue;
   dialog.querySelector('h2').textContent=purchaseLabel(order);
   body.innerHTML=purchaseOrderBody(order);
  }
 }
 if(root.closest('[data-fw-buy-dialog]'))render();
}
function openPurchaseEdit(id,root){
 const order=state.purchaseOrders.find(row=>row.id===id);
 if(!state.canManagePurchases||!order||order.status==='CANCELADA'||!root)return;
 const input=(name,label,type,value,attrs='')=>'<label class="fw-field">'+label+'<input name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+attrs+'></label>';
 const items=purchaseLines(id);
 const fields=input('order_number','Número da OC','text',order.order_number,'required maxlength="100"')+input('ordered_date','Data do pedido','date',order.ordered_date,'required')+input('expected_date','Previsão de entrega','date',order.expected_date)+'<label class="fw-field">Acompanhamento<select name="logistics_stage">'+Object.entries(purchaseLogistics).map(([key,label])=>'<option value="'+key+'" '+(order.logistics_stage===key?'selected':'')+'>'+label+'</option>').join('')+'</select></label>'+input('carrier','Transportadora','text',order.carrier)+input('tracking_code','Rastreio','text',order.tracking_code)+purchasePaymentFields(order)+'<label class="fw-field fw-po-notes">Observação<textarea name="notes" rows="3">'+esc(order.notes)+'</textarea></label>';
 const lines=items.map(item=>{
  const lock=purchaseLineLocked(item),suffix=lock?' readonly':' required';
  return '<section class="fw-po-product" data-fw-edit-line="'+esc(item.id)+'"><h3>'+esc(internalName(state.fabric.find(fabric=>fabric.id===item.fabric_id)))+'</h3><div class="fw-po-fields">'+input('ordered_m','Quantidade (m)','number',item.ordered_m,'min=".001" step=".001"'+suffix)+input('purchase_price_per_m','Preço (R$/m)','number',item.purchase_price_per_m,'min="0" step=".0001"'+suffix)+'</div>'+(lock?'<p>Quantidade e preço bloqueados porque este item já tem recebimento.</p>':'')+'</section>';
 }).join('');
 const dialog=purchasePopup(root,'edit',id,'Editar '+purchaseLabel(order),'<p>'+esc(purchaseSupplier(order))+'</p><form class="fw-po-edit-form"><div class="fw-po-fields">'+fields+'</div>'+lines+purchasePopupError+'<div class="fw-po-actions"><button type="submit">Salvar pedido</button><button type="button" data-fw-po-close>Cancelar</button></div></form>');
 dialog.querySelector('form').addEventListener('submit',async event=>{
  event.preventDefault();
  if(dialog.dataset.saving==='true')return;
  const form=event.currentTarget,data=Object.fromEntries(new FormData(form));
  const lines=[...form.querySelectorAll('[data-fw-edit-line]')].flatMap(row=>{
   const meters=row.querySelector('[name="ordered_m"]');
   return meters.readOnly?[]:[{id:row.dataset.fwEditLine,ordered_m:meters.value,purchase_price_per_m:row.querySelector('[name="purchase_price_per_m"]').value}];
  });
  const error=form.querySelector('[data-fw-po-error]'),buttons=[...dialog.querySelectorAll('button')];
  dialog.dataset.saving='true';
  buttons.forEach(button=>button.disabled=true);
  error.hidden=true;
  try{
   await rpc('fabric_edit_purchase_order_with_payment',{p_organization_id:state.org,p_order_id:id,p_version:order.updated_at,p_order_number:data.order_number,p_ordered_date:data.ordered_date,p_expected_date:data.expected_date||null,p_notes:data.notes,p_logistics_stage:data.logistics_stage,p_carrier:data.carrier,p_tracking_code:data.tracking_code,p_lines:lines,...purchasePaymentArgs(data)});
   await reload();
   refreshPurchaseWindows(root);
   dialog.close();
  }catch(err){error.textContent=err.message||String(err);error.hidden=false;}
  finally{dialog.dataset.saving='false';buttons.forEach(button=>button.disabled=false);}
 });
}

function receivePurchaseItem(id,source){
 const item=state.purchaseItems.find(x=>x.id===id);if(!item)return;
 const dialog=document.createElement('dialog');dialog.className='fw-recipe-dialog';dialog.dataset.request=uid();
 const pending=Math.max(0,n(item.ordered_m)-n(item.received_m));
 dialog.innerHTML='<header class="fw-modal-head"><h2>Receber produto da OC</h2><button type="button" data-fw-receive-close aria-label="Fechar">×</button></header><div class="fw-panel"><p>'+esc(internalName(state.fabric.find(f=>f.id===item.fabric_id)))+' • saldo '+br(pending,3)+' m</p><div data-fw-receive-error class="fw-error" role="alert" hidden></div><form>'+[['quantity_m','Quantidade recebida (m)','number',pending],['lot_code','Lote recebido','text',''],['invoice_number','Número da NF','text',''],['received_date','Data de recebimento','date',new Date().toISOString().slice(0,10)],['freight_cost','Frete desta entrega (R$)','number',0],['other_cost','Outros custos (R$)','number',0]].map(([name,label,type,value])=>'<label class="fw-field">'+label+'<input name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+(type==='number'?'min="'+(name==='quantity_m'?'.001':'0')+'" step=".001"':'')+' '+(name==='quantity_m'?'max="'+pending+'"':'')+' required></label>').join('')+'<button type="submit">Registrar recebimento</button><button type="button" data-fw-receive-close>Cancelar</button></form></div>';
 document.body.appendChild(dialog);dialog.showModal();dialog.addEventListener('cancel',e=>{if(dialog.dataset.saving==='true')e.preventDefault();else dialog.remove();});
 dialog.querySelector('form').addEventListener('submit',async e=>{e.preventDefault();if(dialog.dataset.saving==='true')return;dialog.dataset.saving='true';const buttons=[...dialog.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);const error=dialog.querySelector('[data-fw-receive-error]');error.hidden=true;
 try{const d=Object.fromEntries(new FormData(e.target));await rpc('fabric_receive_purchase_order_item',{p_organization_id:state.org,p_purchase_order_item_id:id,p_quantity_m:n(d.quantity_m),p_lot_code:d.lot_code.trim(),p_invoice_number:d.invoice_number.trim(),p_received_date:d.received_date,p_freight_cost:n(d.freight_cost),p_other_cost:n(d.other_cost),p_idempotency_key:'fabric-po-receipt-'+dialog.dataset.request});await reload();refreshPurchaseWindows(purchaseRoot(source));dialog.close();dialog.remove();}
 catch(err){error.textContent=err.message||String(err);error.hidden=false;}finally{dialog.dataset.saving='false';buttons.forEach(b=>b.disabled=false);}
 });
}

function fabricMatches(a,b){return sameFabricStandard(state.fabric,a,b);}
function internalName(f){const standard=state.standards.find(s=>s.id===f?.standard_id);return standard?standard.code+' • '+standard.name:f?f.code+' • '+f.name:'Tecido não identificado';}
function internalFabricOptions(selected=''){
 if(!state.standards.length)return catalogOptionList(selected);
 const selectedRef=state.fabric.find(f=>f.id===selected);
 return '<option value="">Selecione o tecido padrão GAO</option>'+groupFabricStandards(state.standards.filter(s=>s.active&&(s.material_kind||'TECIDO')==='TECIDO'),state.fabric).map(({standard,references})=>{
  const usable=references.filter(f=>f.active&&f.homologated&&f.standard_link_approved);
  const ref=selectedRef?.standard_id===standard.id?selectedRef:usable.find(f=>f.internal_only)||usable[0];return '<option value="'+(ref?.id||'standard:'+standard.id)+'" '+(selectedRef?.standard_id===standard.id?'selected':'')+'>'+esc(standard.code+' • '+standard.name)+'</option>';
 }).join('');
}
function standardOptions(selected=''){return '<option value="">Padrão GAO</option>'+state.standards.filter(s=>s.active&&(s.material_kind||'TECIDO')==='TECIDO').map(s=>'<option value="'+s.id+'" '+(s.id===selected?'selected':'')+'>'+esc(s.code+' • '+s.name)+'</option>').join('');}
function planningFabrics(){
 if(!state.standards.length)return state.fabric;
 return groupFabricStandards(state.standards,state.fabric).filter(g=>g.references.length).flatMap(({standard,references})=>{const approved=references.filter(f=>f.active&&f.homologated&&f.standard_link_approved),pending=references.filter(f=>!approved.includes(f));return [...(approved.length?[{...approved[0],name:standard.name,color:standard.color,color_reference:standard.code,quality_code:standard.quality_requirement||'—'}]:[]),...pending];});
}
function receiptReferenceOptions(supplier='',selected=''){
 return state.fabric.filter(f=>!f.internal_only&&f.active!==false&&(!supplier||f.supplier_id===supplier)).map(f=>{const standard=state.standards.find(s=>s.id===f.standard_id);return '<option value="'+f.id+'" '+(f.id===selected?'selected':'')+'>'+esc((standard?standard.code+' • ':'')+f.code+' • '+(f.color_reference||f.color||'—')+' • Q'+(f.quality_code||'—'))+'</option>'}).join('');
}
function refreshPurchaseReferences(form){
 const supplier=form.querySelector('select[name="supplier_id"]').value;
 for(const row of form.querySelectorAll('[data-fw-po-line]')){
  const standard=row.querySelector('[data-fw-purchase-standard]').value,select=row.querySelector('[name="fabric_id"]'),previous=select.value;
  const choices=purchaseReferenceChoices(state.fabric,standard,supplier);
  select.innerHTML='<option value="">'+(!supplier?'Escolha o fornecedor':!standard?'Escolha o padrão GAO':choices.length?'Referência homologada do fornecedor':'Sem referência homologada para este fornecedor')+'</option>'+choices.map(f=>'<option value="'+f.id+'" '+(f.id===previous?'selected':'')+'>'+esc(f.code+' • Ref. '+(f.color_reference||'—')+' • Q'+(f.quality_code||'—')+' • '+f.name)+'</option>').join('');
  if(choices.length===1)select.value=choices[0].id;
  const price=row.querySelector('[name="purchase_price_per_m"]'),ref=state.fabric.find(f=>f.id===select.value),lot=state.lots.find(l=>l.fabric_id===ref?.id&&l.supplier_id===supplier);
  if(lot&&(!price.value||price.dataset.auto==='true')){price.value=lot.purchase_price_per_m??lot.effective_price_per_m;price.dataset.auto='true';}else if(!lot&&price.dataset.auto==='true'){price.value='';delete price.dataset.auto;}
 }
}
function forecastProductMatrix(){
 const products=new Map();
 const add=(ref,name)=>{
  const key=String(ref??'').trim();
  if(key&&key.length<=240)products.set(key,name||products.get(key)||key);
 };
 for(const pref of state.forecastPreferences||[])add(pref.product_reference);
 for(const item of state.items)add(item.product_reference,item.product_name);
 for(const recipe of state.recipes)add(recipe.product_reference,recipe.product_name);
 for(const row of window.GAO_LINEN_NEED_SNAPSHOT||state.snapshot||[])add(row.produtoId||row.produtoNome,row.produtoNome);
 const disabled=!state.loaded||state.forecastPreferencesError||!state.canOperateFaction;
 const rows=[...products].sort((a,b)=>a[1].localeCompare(b[1],'pt-BR')).map(([ref,name])=>
  '<tr data-fw-forecast-row data-search="'+esc((ref+' '+name).toLocaleLowerCase('pt-BR'))+'"><td>'+esc(ref)+
  '</td><td>'+esc(name)+'</td><td><label><input type="checkbox" data-fw-forecast-setting="'+esc(ref)+
  '" aria-label="Incluir '+esc(name)+' ('+esc(ref)+') nas provisões" '+(forecastIncluded(ref)?'checked ':'')+
  (disabled?'disabled':'')+'> Incluir</label></td></tr>').join('');
 return '<details class="fw-panel" data-fw-detail-key="forecast-product-matrix"><summary>Matriz de produtos</summary>'+
  '<p>Defina quais produtos aparecem no mapa de peças e entram nas novas provisões automáticas. A alteração é salva ao marcar ou desmarcar.</p>'+
  (state.forecastPreferencesError?'<p role="alert">Não foi possível carregar as configurações. Atualize os dados.</p>':'')+
  '<label class="fw-field">Buscar produto<input type="search" data-fw-forecast-search placeholder="Nome ou referência"></label>'+
  '<p data-fw-forecast-status role="status"></p><div class="fw-table-scroll"><table><thead><tr><th>Referência</th><th>Produto</th><th>Incluir nas provisões</th></tr></thead><tbody>'+
  (rows||'<tr><td colspan="3">Nenhum produto cadastrado.</td></tr>')+'</tbody></table></div></details>';
}

async function saveForecastSetting(input){
 if(!state.canOperateFaction||state.forecastPreferencesError)return;
 const ref=input.dataset.fwForecastSetting,include=input.checked;
 const status=input.closest('details').querySelector('[data-fw-forecast-status]');
 input.disabled=true;
 status.textContent='Salvando…';
 try{
  await rpc('fabric_faction_set_forecast',{p_org:state.org,p_reference:ref,p_include:include});
  state.forecastPreferences=[...(state.forecastPreferences||[]).filter(row=>row.product_reference!==ref),
   {product_reference:ref,include_in_forecast:include}];
  window.dispatchEvent(new CustomEvent('gao-fabric-forecast-setting-saved',{
   detail:{organizationId:state.org,reference:ref,include}
  }));
  status.textContent=include?'Produto incluído no mapa e nas provisões.':'Produto retirado do mapa e das provisões.';
  if(input.closest('dialog[data-fw-buy-dialog]'))render();
 }catch(error){
  input.checked=forecastIncluded(ref);
  status.textContent=error.message||'Não foi possível salvar a configuração.';
 }finally{input.disabled=false;}
}

function standardsManagementView(){
 const fabrics=state.standards.filter(s=>s.active&&(s.material_kind||'TECIDO')==='TECIDO').sort((a,b)=>a.code.localeCompare(b.code));
 const finished=state.standards.filter(s=>s.active&&s.material_kind==='PRODUTO_ACABADO').sort((a,b)=>a.code.localeCompare(b.code));
 return '<div class="fw-panel"><h3>Padrões de tecido GAO</h3><p>Estoque e consumo em metros. Códigos, qualidades Q1/Q2 e tratamentos ficam nas referências de cada fornecedor.</p><button type="button" data-fw-edit-standard="new">Novo padrão de tecido</button>'+groupFabricStandards(fabrics,state.fabric.filter(f=>!f.internal_only)).map(({standard,references})=>'<details class="fw-catalog-edit"><summary><b>'+esc(standard.name)+'</b><small>'+esc(standard.code)+' • '+references.length+' referência(s) de fornecedor • '+(standard.gsm?br(standard.gsm,1)+' g/m²':'Gramatura a conferir')+(standard.width_m?' • '+br(standard.width_m,3)+' m de largura':'')+'</small></summary><p>'+esc(standard.composition||'Composição a conferir')+'</p><button type="button" data-fw-edit-standard="'+standard.id+'">Editar padrão</button> <button type="button" data-fw-standard-origin="'+standard.id+'">Compras, lotes e custos</button>'+references.map(f=>{const supplier=state.suppliers.find(x=>x.id===f.supplier_id);return '<article class="fw-reference"><b>'+esc(supplier?.trade_name||supplier?.legal_name||'Fornecedor não relacionado')+'</b><p>'+esc(f.code+' • '+f.name+' • Ref. '+(f.color_reference||'—')+' • Q'+(f.quality_code||'—'))+'</p><span class="fw-status">'+(f.standard_link_approved?'Vínculo aprovado':'Conferir vínculo')+'</span> <button type="button" data-fw-map-reference="'+f.id+'">Relacionar ao padrão GAO</button></article>'}).join('')+(references.length?'':'<p>Sem referência comercial cadastrada. Relacione a referência do fornecedor antes da compra.</p>')+'</details>').join('')+'</div><div class="fw-panel"><h3>Produtos acabados</h3><p>Itens comprados prontos, classificados em peças. Não entram nas compras ou no consumo de tecido em metros.</p><button type="button" data-fw-edit-standard="new-finished">Novo produto acabado</button>'+finished.map(s=>'<article class="fw-reference"><b>'+esc(s.name)+'</b><p>'+esc(s.code)+' • Unidade: peça</p><button type="button" data-fw-edit-standard="'+s.id+'">Editar cadastro</button></article>').join('')+'</div>';
}

function fabricReferenceForm(supplierId=''){
 const supplierField=supplierId?'<input type="hidden" name="supplier_id" value="'+esc(supplierId)+'">':
  '<label class="fw-field">Fornecedor<select name="supplier_id" required>'+supplierOptionList()+'</select></label>';
 const fields=[
  ['code','Código comercial','required'],['name','Nome do tecido','required'],['fabric_type','Tipo'],['composition','Composição'],
  ['color','Cor'],['color_reference','Referência da cor','required'],['quality_code','Qualidade Q','required'],
  ['width_m','Largura (m)','type="number" step=".001"']
 ];
 return '<form data-fw-form="fabric"><label class="fw-field">Padrão GAO<select name="standard_id" required>'+standardOptions()+'</select></label>'+supplierField+
  fields.map(([name,label,attributes=''])=>'<label class="fw-field">'+label+'<input name="'+name+'" '+attributes+'></label>').join('')+
  '<label><input type="checkbox" name="homologated"> Referência conferida e homologada</label><button>Cadastrar tecido</button></form>';
}

function supplierListView(){
 return '<div class="fw-panel" data-fw-supplier-list><h3>Linhas cadastradas</h3>'+state.suppliers.map(supplier=>
  '<article class="fw-reference"><b>'+esc(supplier.trade_name||supplier.legal_name)+'</b><p>'+esc(supplier.supply_lines||'Linha não informada')+'</p>'+
  '<button type="button" data-fw-edit-supplier="'+esc(supplier.id)+'">Editar fornecedor</button></article>'
 ).join('')+'</div>';
}

function supplierEditorView(supplier){
 const fields=[['legal_name','Razão social'],['trade_name','Nome fantasia'],['cnpj','CNPJ'],['supply_lines','Linhas de fornecimento'],['lead_days','Prazo (dias)']];
 const references=state.fabric.filter(reference=>!reference.internal_only&&reference.supplier_id===supplier.id);
 const rows=references.map(reference=>{
  const approved=reference.homologated&&reference.standard_link_approved;
  const status=reference.active===false?'Inativa':approved?'Homologada':'Pendente de homologação';
  return '<details class="fw-catalog-edit"><summary><b>'+esc(reference.code+' • '+reference.name)+'</b><small>'+status+'</small></summary>'+
   '<form data-fw-form="standardReference"><input type="hidden" name="id" value="'+esc(reference.id)+'"><input type="hidden" name="supplier_id" value="'+esc(supplier.id)+'">'+
   '<label class="fw-field">Padrão GAO<select name="standard_id" required>'+standardOptions(reference.standard_id)+'</select></label>'+
   '<label><input type="checkbox" name="standard_link_approved" '+(approved?'checked':'')+'> Conferi e aprovo a referência comercial para este padrão</label>'+
   '<button>Salvar vínculo</button></form></details>';
 }).join('');
 return '<form data-fw-form="supplier"><input type="hidden" name="id" value="'+esc(supplier.id)+'">'+fields.map(([name,label])=>
  '<label class="fw-field">'+label+'<input name="'+name+'" value="'+esc(supplier[name]??'')+'" '+(name==='legal_name'?'required':name==='lead_days'?'type="number" min="0" step="1"':'')+'></label>'
 ).join('')+'<button>Salvar fornecedor</button></form>'+
 '<h3>Tecidos do fornecedor</h3>'+(rows||'<p>Nenhuma referência comercial cadastrada.</p>')+
 '<details class="fw-catalog-edit"><summary>Adicionar referência de tecido</summary><p>Confira composição, gramatura, largura, tratamento e cor antes de homologar.</p>'+
 fabricReferenceForm(supplier.id)+'</details>';
}

function openStandardWindow(kind,id){
 if(document.querySelector('[data-fw-standard-dialog]'))return;
 const dialog=document.createElement('dialog');dialog.className='fw-recipe-dialog';dialog.setAttribute('data-fw-standard-dialog','');dialog.setAttribute('aria-labelledby','fw-standard-title');
 let body='',title='';
 if(kind==='supplier'){
  const supplier=state.suppliers.find(item=>item.id===id);
  if(!supplier)return;
  title='Editar fornecedor · '+esc(supplier.trade_name||supplier.legal_name);
  dialog.dataset.fwSupplierEditor=id;
  body=supplierEditorView(supplier);
 }else if(kind==='standard'){
  const r=state.standards.find(s=>s.id===id)||{},materialKind=r.material_kind||(id==='new-finished'?'PRODUTO_ACABADO':'TECIDO');title=r.id?'Editar padrão GAO':materialKind==='PRODUTO_ACABADO'?'Novo produto acabado':'Novo padrão de tecido';
  body='<p>Tipo: '+(materialKind==='PRODUTO_ACABADO'?'produto acabado • unidade: peça':'tecido • unidade: metro')+'</p><form data-fw-form="standard"><input type="hidden" name="material_kind" value="'+materialKind+'"><input type="hidden" name="id" value="'+esc(r.id||'')+'">'+[['code','Código GAO'],['name','Nome padronizado'],['fabric_type','Tipo de tecido'],['composition','Composição'],['color','Cor GAO'],['width_m','Largura (m)'],['gsm','Gramatura (g/m²)'],['quality_requirement','Requisito de qualidade'],['notes','Notas técnicas']].map(([key,label])=>'<label class="fw-field">'+label+'<input name="'+key+'" '+(['width_m','gsm'].includes(key)?'type="number" min=".001" step=".001"':'')+' value="'+esc(r[key]??'')+'" '+(['code','name'].includes(key)?'required':'')+'></label>').join('')+'<button>Salvar padrão</button><button type="button" data-fw-standard-close>Cancelar</button></form>';
 }else if(kind==='reference'){
  const r=state.fabric.find(f=>f.id===id);if(!r)return;title='Referência do fornecedor → padrão GAO';body='<p><b>'+esc(r.code+' • '+r.name+' • Ref. '+r.color_reference+' • Q'+r.quality_code)+'</b></p><p>Confira composição, gramatura, largura, tratamento e cor antes de homologar equivalência com outro material.</p><form data-fw-form="standardReference"><input type="hidden" name="id" value="'+r.id+'"><label class="fw-field">Padrão GAO<select name="standard_id" required>'+standardOptions(r.standard_id)+'</select></label><label class="fw-field">Fornecedor<select name="supplier_id" required>'+supplierOptionList(r.supplier_id)+'</select></label><label><input type="checkbox" name="standard_link_approved" '+(r.standard_link_approved?'checked':'')+'> Conferi e aprovo a referência comercial para este padrão</label><button>Salvar vínculo</button><button type="button" data-fw-standard-close>Cancelar</button></form>';
 }else{
  const r=state.standards.find(s=>s.id===id);title='Origem das compras e custo por lote';const ids=new Set(state.fabric.filter(f=>f.standard_id===id).map(f=>f.id));
  const lots=state.lots.filter(l=>ids.has(l.fabric_id));body='<p><b>'+esc(r?.code+' • '+r?.name)+'</b></p><div class="fw-table-scroll"><table><thead><tr><th>Fornecedor / referência</th><th>NF / lote</th><th>Recebido</th><th>Custo efetivo</th></tr></thead><tbody>'+lots.map(l=>{const f=state.fabric.find(f=>f.id===l.fabric_id),v=state.suppliers.find(v=>v.id===l.supplier_id);return '<tr><td>'+esc(v?.trade_name||v?.legal_name||'—')+'<small>'+esc(f?.code+' • '+f?.color_reference+' • Q'+f?.quality_code)+'</small></td><td>NF '+esc(l.invoice_number||'—')+'<small>'+esc(l.lot_code)+' • '+esc(l.received_date||'—')+'</small></td><td>'+br(l.quantity_received_m,3)+' m</td><td>R$ '+br(l.effective_price_per_m,4)+'/m</td></tr>'}).join('')+'</tbody></table></div><h3>Consumo registrado na produção</h3>'+state.moves.filter(m=>m.movement_type==='ENVIO_FACCAO'&&lots.some(l=>l.id===m.lot_id)).map(m=>{const i=state.items.find(i=>i.id===m.order_item_id),o=state.orders.find(o=>o.id===i?.order_id),l=lots.find(l=>l.id===m.lot_id);return '<p>OS '+esc(o?.order_number)+' • '+esc(i?.product_name)+' • lote '+esc(l?.lot_code)+' • '+br(m.quantity_m,3)+' m × R$ '+br(m.unit_cost_per_m,4)+'/m = R$ '+br(n(m.quantity_m)*n(m.unit_cost_per_m))+'</p>'}).join('')+'<p>A quantidade e o custo do lote utilizado ficam registrados em cada movimento de corte.</p>';
 }
 dialog.innerHTML='<header class="fw-modal-head"><h2 id="fw-standard-title">'+title+'</h2><button type="button" data-fw-standard-close aria-label="Fechar">×</button></header><div class="fw-panel"><div data-fw-standard-error class="fw-error" role="alert" hidden></div>'+body+'</div>';document.body.appendChild(dialog);dialog.showModal();dialog.addEventListener('cancel',e=>{if(dialog.dataset.saving==='true')e.preventDefault();else dialog.remove();});
}
function catalogOptionList(selected=''){
 return '<option value="">Selecione tecido homologado</option>'+state.fabric.filter(f=>f.active&&!f.internal_only).map(f=>'<option value="'+f.id+'" '+(f.id===selected?'selected':'')+'>'+esc(f.code+' • '+f.name+' • '+(f.color||'cor não informada')+' • Ref. '+(f.color_reference||'—')+' • Q'+(f.quality_code||'—')+(f.homologated?' • HOMOLOGADO':' • PENDENTE'))+'</option>').join('');
}
function supplierOptionList(selected=''){
 return '<option value="">Fornecedor não identificado</option>'+state.suppliers.map(s=>'<option value="'+s.id+'" '+(s.id===selected?'selected':'')+'>'+esc(s.trade_name||s.legal_name)+'</option>').join('');
}
function catalogManagementView(){
 const catalogRows=state.fabric.filter(f=>!f.internal_only).map(f=>'<section data-fw-catalog-row data-search="'+esc([f.code,f.name,f.color,f.color_reference,f.quality_code,f.composition].join(' ').toLocaleLowerCase('pt-BR'))+'"><div class="fw-catalog-actions"><button type="button" data-fw-catalog-action="edit" data-id="'+f.id+'">Editar</button><button type="button" data-fw-catalog-action="copy" data-id="'+f.id+'">Duplicar / nova cor</button><button type="button" data-fw-catalog-action="toggle" data-id="'+f.id+'">'+(f.active===false?'Reativar':'Inativar')+'</button><button type="button" data-fw-catalog-action="delete" data-id="'+f.id+'">Excluir</button></div><details class="fw-catalog-edit"><summary><b>'+esc(f.code+' • '+f.name)+'</b> — '+esc(f.color||'cor não informada')+' • Ref. '+esc(f.color_reference||'—')+' • Q'+esc(f.quality_code||'—')+' <span class="fw-status">'+(f.active===false?'INATIVO':f.homologated?'HOMOLOGADO':'PENDENTE DE HOMOLOGAÇÃO')+'</span></summary><form data-fw-form="catalogEdit"><input type="hidden" name="id" value="'+f.id+'"><input name="code" aria-label="Código GAO ou fabricante" placeholder="Código" value="'+esc(f.code)+'" required><input name="name" aria-label="Nome oficial do tecido" placeholder="Nome oficial" value="'+esc(f.name)+'" required><input name="fabric_type" aria-label="Fornecedor e tipo" placeholder="Fornecedor e tipo" value="'+esc(f.fabric_type||'')+'"><input name="composition" aria-label="Composição" placeholder="Composição" value="'+esc(f.composition||'')+'"><input name="color" aria-label="Cor homologada" placeholder="Cor homologada" value="'+esc(f.color||'')+'"><input name="color_reference" aria-label="Referência oficial da cor" placeholder="Ref. oficial (ex.: P53)" value="'+esc(f.color_reference||'')+'" required><input name="quality_code" aria-label="Qualidade Q" placeholder="Q (ex.: 1 ou 2)" value="'+esc(f.quality_code||'')+'" required><input name="width_m" type="number" min="0" step=".001" aria-label="Largura em metros" placeholder="Largura (m)" value="'+esc(f.width_m??'')+'"><label><input type="checkbox" name="homologated" '+(f.homologated?'checked':'')+'> Referência conferida e homologada pela GAO</label><button type="submit">Salvar referência comercial</button></form></details></section>').join('');
 const aliasRows=state.aliases.map(a=>{
  const canonical=state.fabric.find(f=>f.id===a.fabric_id);
  return '<details class="fw-catalog-edit"><summary><b>NF: '+esc(a.supplier_item_code||'sem código')+' • '+esc(a.supplier_item_description||'descrição não informada')+'</b> → '+esc(canonical?.color_reference||'ref. —')+' / Q'+esc(canonical?.quality_code||'—')+' <span class="fw-status">'+(a.active===false?'INATIVO':a.homologated?'HOMOLOGADO':'PENDENTE')+'</span></summary><form data-fw-form="aliasEdit"><input type="hidden" name="id" value="'+a.id+'"><select name="fabric_id" required>'+catalogOptionList(a.fabric_id)+'</select><select name="supplier_id">'+supplierOptionList(a.supplier_id||'')+'</select><input name="supplier_item_code" aria-label="Código na NF" placeholder="Código do item na NF" value="'+esc(a.supplier_item_code||'')+'"><input name="supplier_item_description" aria-label="Descrição exata na NF" placeholder="Descrição exata da NF" value="'+esc(a.supplier_item_description||'')+'"><input name="invoice_color_reference" aria-label="Referência na NF" placeholder="Referência como veio na NF" value="'+esc(a.invoice_color_reference||'')+'"><input name="invoice_quality_code" aria-label="Qualidade na NF" placeholder="Q como veio na NF" value="'+esc(a.invoice_quality_code||'')+'"><input name="source_invoice_number" aria-label="Número da NF" placeholder="Número da NF" value="'+esc(a.source_invoice_number||'')+'"><input name="notes" aria-label="Observação" placeholder="Observação da conferência" value="'+esc(a.notes||'')+'"><label><input type="checkbox" name="homologated" '+(a.homologated?'checked':'')+'> Vínculo conferido pela GAO</label><label><input type="checkbox" name="active" '+(a.active===false?'':'checked')+'> Vínculo ativo</label><button type="submit">Salvar vínculo</button></form></details>';
 }).join('');
 return '<div class="fw-panel"><h3>Referências comerciais por fornecedor</h3><p>Estes são os códigos e as descrições originais dos fornecedores. O padrão interno GAO fica no cadastro acima; cada referência comercial precisa estar relacionada ao padrão e ao fornecedor corretos.</p><label>Buscar tecido<input type="search" data-fw-catalog-search placeholder="Código, nome, cor ou referência"></label><p>Inativar retira o tecido das novas seleções. Excluir só é permitido quando não há vínculos; o histórico de estoque é preservado.</p><div class="fw-table-scroll">'+(catalogRows||'<p>Nenhum tecido cadastrado.</p>')+'</div></div><div class="fw-panel"><h3>Relacionar códigos e descrições de NF</h3><p>Cadastre o texto exatamente como aparece na nota e associe ao tecido, cor, referência e Q corretos. Vínculos pendentes não entram como equivalência homologada.</p><form data-fw-form="aliasCreate"><select name="fabric_id" required>'+catalogOptionList()+'</select><select name="supplier_id">'+supplierOptionList()+'</select><input name="supplier_item_code" aria-label="Código do item na NF" placeholder="Código na NF / fornecedor"><input name="supplier_item_description" aria-label="Descrição exata da NF" placeholder="Descrição exata da NF"><input name="invoice_color_reference" aria-label="Referência da cor na NF" placeholder="Ref. como veio na NF"><input name="invoice_quality_code" aria-label="Qualidade na NF" placeholder="Q como veio na NF"><input name="source_invoice_number" aria-label="Número da NF" placeholder="Número da NF"><input name="notes" aria-label="Observação" placeholder="Observação da conferência"><label><input type="checkbox" name="homologated"> Confirmo a equivalência para homologação</label><button type="submit">Salvar relação</button></form><div class="fw-table-scroll">'+(aliasRows||'<p>Nenhum código de NF relacionado ainda.</p>')+'</div></div>';
}
function stockView(){
 const bal=liveBalances();
 const stock=planningFabrics().map(f=>{
  const ls=bal.filter(b=>fabricMatches(b.fabric_id,f.id));
  const approved=ls.filter(l=>l.quality_status==='APROVADO').reduce((a,l)=>a+l.onhand,0);
  const pending=ls.filter(l=>l.quality_status==='PENDENTE').reduce((a,l)=>a+l.onhand,0);
  const rejected=ls.filter(l=>l.quality_status==='REPROVADO').reduce((a,l)=>a+l.onhand,0);
  const reserved=ls.reduce((a,l)=>a+l.reserved,0);
  return '<tr><td><b>'+esc(internalName(f))+'</b><small>'+esc(f.fabric_type||'')+' '+esc(f.composition||'')+' • '+esc(f.color||'')+' • Ref. '+esc(f.color_reference||'—')+' • Q'+esc(f.quality_code||'—')+'</small></td><td>'+br(approved,2)+' m</td><td>'+br(pending,2)+' m</td><td>'+br(rejected,2)+' m</td><td>'+br(reserved,2)+' m</td><td>R$ '+br(ls.reduce((a,l)=>a+n(l.effective_price_per_m)*l.onhand,0),2)+'</td></tr>';
 }).join('');
 const lotRows=state.lots.map(l=>'<tr><td>'+esc((state.fabric.find(f=>f.id===l.fabric_id)?.name||'—')+' • Ref. '+(state.fabric.find(f=>f.id===l.fabric_id)?.color_reference||'—')+' • Q'+(state.fabric.find(f=>f.id===l.fabric_id)?.quality_code||'—'))+'</td><td>'+esc(l.lot_code)+'</td><td>'+br(l.quantity_received_m,2)+' m</td><td>R$ '+br(l.effective_price_per_m,4)+'/m</td><td>'+esc(l.quality_status)+'</td><td>'+'<button type="button" data-fw-tab="quality">Abrir Qualidade</button>'+'</td></tr>').join('');
 return purchaseOrderView()+'<div class="fw-panel"><h3>Cadastrar referência de fornecedor</h3><p>Escolha um modelo para preencher os dados técnicos. Confira a nova cor, referência e qualidade antes de salvar.</p><select data-fw-catalog-model aria-label="Usar tecido como modelo"><option value="">Usar tecido cadastrado como modelo</option>'+catalogOptionList()+'</select>'+fabricReferenceForm()+'</div>'+catalogManagementView()+'<div class="fw-panel"><h3>Fornecedor</h3><form data-fw-form="supplier"><input name="legal_name" placeholder="Razão social" required><input name="trade_name" placeholder="Nome fantasia"><input name="cnpj" placeholder="CNPJ"><input name="supply_lines" placeholder="Linhas de fornecimento"><input name="lead_days" type="number" placeholder="Prazo (dias)"><button>Cadastrar fornecedor</button></form></div><div class="fw-panel"><h3>Registrar compra recebida / lote</h3><label>Importar XML da NF<input type="file" data-fw-invoice-xml accept=".xml"></label><div data-fw-invoice-preview></div><p>A gravação cria lote e entrada de estoque numa única operação. Registre apenas material fisicamente recebido.</p><form data-fw-form="receipt"><select name="fabric_id" required><option value="">Referência comercial da NF</option>'+receiptReferenceOptions()+'</select><select name="supplier_id"><option value="">Fornecedor (opcional)</option>'+state.suppliers.map(s=>'<option value="'+s.id+'">'+esc(s.trade_name||s.legal_name)+'</option>').join('')+'</select><input name="lot_code" placeholder="Lote" required><input name="invoice_number" placeholder="NF"><input name="invoice_item_code" placeholder="Código do item na NF"><input name="invoice_item_description" placeholder="Descrição exata na NF"><input name="invoice_color_reference" placeholder="Ref. de cor como veio na NF"><input name="invoice_quality_code" placeholder="Q como veio na NF"><label><input type="checkbox" name="invoice_alias_homologated"> Confirmei a equivalência da NF</label><input name="quantity_m" type="number" min=".001" step=".001" placeholder="Quantidade (m)" required><input name="purchase_price_per_m" type="number" min="0" step=".0001" placeholder="R$/m" required><input name="freight_cost" type="number" min="0" step=".01" placeholder="Frete R$"><input name="other_cost" type="number" min="0" step=".01" placeholder="Outros custos R$"><input name="received_date" type="date"><button>Registrar recebimento</button></form></div><div class="fw-panel"><h3>Saldo dos lotes após a posição física</h3><p>Os lotes anteriores podem ser consultados em Lotes recebidos. A posição física da facção está na tabela acima.</p><div class="fw-table-scroll"><table><thead><tr><th>Tecido</th><th>Liberado</th><th>Aguardando inspeção</th><th>Reprovado</th><th>Reservado</th><th>Valor em estoque</th></tr></thead><tbody>'+(stock||'<tr><td colspan="6">Cadastre os tecidos para iniciar.</td></tr>')+'</tbody></table></div></div><div class="fw-panel"><h3>Lotes recebidos e aprovação</h3><p>Lotes só podem ser enviados à facção depois de aprovados.</p><div class="fw-table-scroll"><table><thead><tr><th>Tecido</th><th>Lote</th><th>Qtd.</th><th>Custo efetivo</th><th>Inspeção do lote</th><th>Ação</th></tr></thead><tbody>'+(lotRows||'<tr><td colspan="6">Nenhum lote recebido.</td></tr>')+'</tbody></table></div></div>';
}
function lotInspectionView(lot){
 const f=state.fabric.find(x=>x.id===lot.fabric_id),inspections=state.inspections.filter(i=>i.lot_id===lot.id);
 return '<div class="fw-panel"><button type="button" data-fw-quality-all>Ver todas as avaliações</button><h3>Qualidade • '+esc(lot.lot_code)+'</h3><p>NF '+esc(lot.invoice_number||'—')+' • '+esc(f?.name||'—')+' • Ref. '+esc(f?.color_reference||'—')+' • '+br(lot.quantity_received_m,3)+' m</p><p><b>Situação: '+esc(lot.quality_status)+'</b></p>'+ (inspections.map(i=>'<article><p>'+esc(i.inspection_status)+' • '+esc(i.inspected_at||'')+'</p><p>'+esc(i.notes||'')+'</p>'+(i.report_path?'<button type="button" data-fw-report="'+esc(i.report_path)+'">Abrir relatório</button>':'<p>Sem relatório anexado neste registro.</p>')+'</article>').join('')||'<p>Nenhum relatório de inspeção vinculado a este lote.</p>')+'</div>';
}
function qualityView(){
 const focusLot=state.lots.find(l=>l.id===state.qualityLot);if(focusLot&&focusLot.quality_status==='APROVADO')return lotInspectionView(focusLot);
 const pending=state.lots.filter(l=>l.quality_status==='PENDENTE');
 const latest=lotId=>state.inspections.find(i=>i.lot_id===lotId);
 const cards='<div class="fw-cards"><article><small>Aguardando inspeção</small><b>'+pending.length+'</b></article><article><small>Aprovados</small><b>'+state.lots.filter(l=>l.quality_status==='APROVADO').length+'</b></article><article><small>Reprovados</small><b>'+state.lots.filter(l=>l.quality_status==='REPROVADO').length+'</b></article></div>';
 const groups=groupPendingFabricLotsByInvoice(state.lots);
 if(!groups.some(g=>g.invoice===state.qualityInvoice))state.qualityInvoice=groups[0]?.invoice||'';
 const selected=groups.find(g=>g.invoice===state.qualityInvoice)||groups[0];
 const invoiceTabs=groups.map(g=>'<button type="button" data-fw-quality-invoice="'+esc(g.invoice)+'" class="'+(g.invoice===selected?.invoice?'active':'')+'">NF '+esc(g.invoice)+' • '+g.lots.length+' lote(s)</button>').join('');
 const criteria=[['visual_ok','Aspecto e integridade visual conformes'],['color_ok','Cor compatível com o padrão homologado'],['composition_ok','Composição/identificação compatível com o pedido'],['width_ok','Largura dentro da especificação'],['defects_ok','Sem defeitos, manchas ou contaminação'],['invoice_match','NF, tecido, referência e Q conferidos']];
 const lotCards=selected?'<div class="fw-panel"><h4>NF '+esc(selected.invoice)+' • Avaliação conjunta</h4><p>Confira cada lote abaixo. A decisão escolhida e o relatório anexado serão aplicados aos lotes desta nota; o checklist é individual por lote.</p><form data-fw-form="qualityBatch" enctype="multipart/form-data"><div class="fw-table-scroll"><table><thead><tr><th>Lote / tecido</th><th>Quantidade</th><th>Conferência deste lote</th></tr></thead><tbody>'+selected.lots.map(l=>{const f=state.fabric.find(x=>x.id===l.fabric_id),s=latest(l.id);return '<tr><td><b>'+esc(l.lot_code)+'</b><small>'+esc(f?.name||'Tecido')+' • Cor '+esc(f?.color||'—')+' • Ref. '+esc(f?.color_reference||'—')+' • Q'+esc(f?.quality_code||'—')+' • recebido '+esc(l.received_date||'—')+'</small>'+(s?'<small>Última avaliação: '+esc(s.inspection_status)+' em '+esc(s.inspected_at||'')+'</small>':'')+(s?.report_path?'<button type="button" data-fw-report="'+esc(s.report_path)+'">Abrir último relatório</button>':'')+'</td><td>'+br(l.quantity_received_m,2)+' m</td><td>'+criteria.map(([key,label])=>'<label><input type="checkbox" data-fw-lot-check="'+esc(l.id)+'" data-fw-criterion="'+key+'"> '+label+'</label>').join('')+'</td></tr>'}).join('')+'</tbody></table></div><label>Decisão para esta NF <select name="inspection_status" required><option value="">Escolha uma decisão</option><option value="APROVADO">Aprovar os lotes conformes</option><option value="REPROVADO">Reprovar e bloquear os lotes</option></select></label><label>Relatório/evidência desta NF <input name="report" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" required></label><textarea name="notes" placeholder="Observação da avaliação; obrigatório se reprovar"></textarea><button type="submit">Registrar avaliação dos '+selected.lots.length+' lote(s)</button></form></div>':'<p>Nenhum lote pendente de avaliação.</p>';
 const history=state.inspections.map(i=>{const l=state.lots.find(x=>x.id===i.lot_id),f=state.fabric.find(x=>x.id===l?.fabric_id);return '<tr><td>'+esc(f?.name||'—')+' • Ref. '+esc(f?.color_reference||'—')+' • Q'+esc(f?.quality_code||'—')+'</td><td>'+esc(l?.lot_code||'—')+'</td><td>'+esc(i.inspection_status)+'</td><td>'+esc(i.inspected_at||'')+'</td><td>'+esc(i.report_filename||'')+'</td><td><button type="button" data-fw-report="'+esc(i.report_path)+'">Abrir relatório</button></td></tr>'}).join('');
 return '<div class="fw-panel"><h3>Qualidade de tecidos • avaliação e liberação</h3><p>As abas agrupam os lotes por nota fiscal. Para aprovar, todos os critérios precisam estar conformes em cada lote e é necessário anexar evidência. A reprovação mantém os lotes bloqueados no estoque.</p>'+cards+'<nav class="fw-tabs" aria-label="Notas fiscais para avaliar">'+(invoiceTabs||'<span>Nenhuma nota aguardando avaliação.</span>')+'</nav>'+lotCards+'</div><div class="fw-panel"><h3>Histórico de inspeções</h3><div class="fw-table-scroll"><table><thead><tr><th>Tecido / referência</th><th>Lote</th><th>Decisão</th><th>Data e hora</th><th>Arquivo</th><th>Ação</th></tr></thead><tbody>'+(history||'<tr><td colspan="6">Nenhuma inspeção registrada.</td></tr>')+'</tbody></table></div></div>';
}
async function uploadQualityReport(path,file){
 const url=SB+'/storage/v1/object/fabric-quality-reports/'+path.split('/').map(encodeURIComponent).join('/');
 const send=()=>fetch(url,{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+state.session.access_token,'Content-Type':file.type,'x-upsert':'false'},body:file});
 let response=await send();let text=await response.text();
 if(!response.ok&&[401,403].includes(response.status)&&/exp|expired|timestamp|jwt/i.test(text)&&typeof window.GAO_REFRESH_SESSION==='function'){
  state.session=await window.GAO_REFRESH_SESSION();response=await send();text=await response.text();
 }
 if(!response.ok)throw Error('Falha ao enviar relatório: '+text);
}
async function saveQualityBatch(form){
 const file=form.querySelector('[name=report]')?.files?.[0];if(!file)throw Error('Anexe o relatório ou evidência da NF.');
 const allowed=['application/pdf','image/jpeg','image/png','image/webp'];if(!allowed.includes(file.type))throw Error('Use PDF, JPG, PNG ou WEBP.');if(file.size>20*1024*1024)throw Error('O arquivo deve ter no máximo 20 MB.');
 const status=form.querySelector('[name=inspection_status]')?.value;if(!status)throw Error('Escolha a decisão da nota fiscal.');
 const lots=groupPendingFabricLotsByInvoice(state.lots).find(g=>g.invoice===state.qualityInvoice)?.lots||[];
 if(!lots.length)throw Error('Esta nota não possui lotes aguardando avaliação. Atualize os dados.');
 if(status==='REPROVADO'&&!form.querySelector('[name=notes]')?.value.trim())throw Error('Descreva o motivo da reprovação.');
 const checks=[...form.querySelectorAll('[data-fw-lot-check]')],criteria=['visual_ok','color_ok','composition_ok','width_ok','defects_ok','invoice_match'];
 const checklistByLot=Object.fromEntries(lots.map(l=>[l.id,Object.fromEntries(criteria.map(key=>[key,checks.some(c=>c.dataset.fwLotCheck===l.id&&c.dataset.fwCriterion===key&&c.checked)]))]));
 if(status==='APROVADO'&&Object.entries(checklistByLot).some(([,c])=>Object.values(c).some(v=>!v)))throw Error('Para aprovar a NF, marque conformes os seis critérios em cada lote.');
 if(lots.length>1&&!confirm('Registrar '+status+' para todos os '+lots.length+' lotes da NF '+state.qualityInvoice+'? A decisão e o relatório serão vinculados a cada lote.'))return;
 let completed=0;
 for(const lot of lots){
  const path=state.org+'/'+lot.id+'/'+uid()+'-'+file.name.replace(/[^a-zA-Z0-9._-]/g,'_');
  await uploadQualityReport(path,file);
  try{await rpc('record_fabric_lot_inspection',{p_organization_id:state.org,p_lot_id:lot.id,p_status:status,p_checklist:checklistByLot[lot.id],p_report_path:path,p_report_filename:file.name,p_report_mime_type:file.type,p_report_size_bytes:file.size,p_notes:form.querySelector('[name=notes]')?.value||null});completed++}
  catch(err){await fetch(SB+'/storage/v1/object/fabric-quality-reports/'+path.split('/').map(encodeURIComponent).join('/'),{method:'DELETE',headers:{apikey:KEY,Authorization:'Bearer '+state.session.access_token}}).catch(()=>{});if(completed)throw Error('A avaliação foi gravada em '+completed+' lote(s), mas falhou no lote '+lot.lot_code+': '+(err.message||err));throw err}
 }
}
async function openQualityReport(path){const win=window.open('about:blank','_blank');try{const r=await api('/storage/v1/object/sign/fabric-quality-reports/'+path.split('/').map(encodeURIComponent).join('/'),{method:'POST',body:JSON.stringify({expiresIn:3600})});const url=r.signedURL?.startsWith('http')?r.signedURL:SB+r.signedURL;if(!r.signedURL)throw Error('Não foi possível gerar o link do relatório.');if(win)win.location=url;else location.href=url}catch(err){win?.close();throw err}}
function recipeView(){
 const linkedOptions=state.materialLinks.map(l=>'<option value="'+esc(l.product_reference)+'">'+esc(l.product_reference+' • '+l.product_name)+'</option>').join('');
 const costs=state.costReferences.filter(r=>r.product_name);
 const costOptions=costs.map(r=>'<option value="'+r.id+'">'+esc(fabricCostReferenceLabel(r)+' • '+br(r.consumption_m_per_piece,3)+' m/peça • custo total R$ '+br(r.total_cost_per_piece)+'/peça')+'</option>').join('');
 const consumption=latestFabricConsumptionByVariant(state.consumptionReferences);
 const consumptionOptions=consumption.map(r=>'<option value="'+esc(r.variant_key)+'">'+esc([r.product_code||'sem código',r.product_name,r.size,r.fabric_description,r.color_description].filter(Boolean).join(' • '))+' — '+br(r.consumption_m_per_piece,4)+' m/peça'+(r.historical_consumptions.length>1?' • consumo revisado':'')+'</option>').join('');
 const unassigned=state.costReferences.filter(r=>!r.product_name).map(r=>'<tr><td>'+esc(r.fabric_description||'—')+'</td><td>'+esc(r.color_description||'—')+'</td><td>'+esc(r.supplier_name||'—')+'</td><td>'+br(r.quantity,0)+'</td><td>'+br(r.consumption_m_per_piece,3)+' m/peça</td><td>R$ '+br(r.fabric_cost_per_piece)+'</td><td>R$ '+br(r.faction_cost_per_piece)+'</td><td>R$ '+br(r.extras_cost_per_piece)+'</td><td>R$ '+br(r.total_cost_per_piece)+'</td><td>linha '+esc(r.source_row)+'</td></tr>').join('');
 const recipeRows=state.recipes.map(r=>{const f=state.fabric.find(x=>x.id===r.fabric_id),cr=state.costReferences.find(x=>x.id===r.cost_reference_id);return '<tr><td>'+esc(r.product_reference)+' • '+esc(r.product_name)+'</td><td>'+esc(internalName(f))+'</td><td>'+br(r.consumption_m_per_piece,4)+' m</td><td>R$ '+br(r.faction_cost_per_piece)+'</td><td>R$ '+br(r.label_cost_per_piece)+' / R$ '+br(r.rfid_cost_per_piece)+'</td><td>R$ '+br(r.extras_cost_per_piece)+'</td><td>R$ '+br(cr?.total_cost_per_piece)+'</td><td>'+esc(cr?cr.source_block+' • linha '+cr.source_row:'Manual')+'</td><td><button type="button" data-fw-edit-recipe="'+esc(r.id)+'">Editar</button></td></tr>'}).join('');
 return '<div class="fw-panel"><h3>Ficha técnica por peça</h3><p>Base: arquivo Controle de Tecido, aba Custo de Produção. Escolha a peça com seu tecido, cor e fornecedor para carregar os custos unitários; depois vincule o código exato da demanda e o tecido homologado.</p><label>Peças com consumo já vinculado<select data-fw-material-link><option value="">Escolher peça para concluir o vínculo do tecido</option>'+linkedOptions+'</select></label><form data-fw-form="recipe"><label class="fw-source-picker">Custo de produção por peça <select name="cost_reference_id" data-fw-cost-source><option value="">Escolher peça, tecido e cor</option>'+costOptions+'</select></label><small data-fw-cost-note class="fw-note">As bases A/B e as variantes por tecido/cor ficam separadas porque a planilha não identifica qual quadro A/B está vigente.</small><label class="fw-source-picker">Consumo por tamanho/variação (opcional) <select data-fw-consumption-source><option value="">Usar consumo do custo de produção</option>'+consumptionOptions+'</select></label><small data-fw-consumption-note class="fw-note">Complemento do mesmo arquivo Controle de Tecido, aba Pedido Produção. Altera somente o consumo da ficha.</small><select name="fabric_id" required>'+internalFabricOptions()+'</select><input name="product_reference" placeholder="Código exato da peça na demanda" required><input name="product_name" placeholder="Nome da peça" required><input name="consumption_m_per_piece" type="number" min=".0001" step=".0001" placeholder="Consumo (m/peça)" required><input name="faction_cost_per_piece" type="number" min="0" step=".01" placeholder="Facção R$/peça"><input name="label_cost_per_piece" type="number" min="0" step=".01" placeholder="Etiqueta R$/peça" value="0.22"><input name="rfid_cost_per_piece" type="number" min="0" step=".01" placeholder="RFID R$/peça" value="1.98"><input name="manual_extras_per_piece" type="number" min="0" step=".01" placeholder="Outros insumos R$/peça"><button>Salvar ficha técnica</button></form><div class="fw-table-scroll"><table><thead><tr><th>Peça</th><th>Tecido homologado</th><th>Consumo</th><th>Facção</th><th>Etiqueta / RFID</th><th>Insumos por peça</th><th>Total ref. planilha</th><th>Fonte</th><th>Ação</th></tr></thead><tbody>'+(recipeRows||'<tr><td colspan="9">Nenhuma ficha técnica cadastrada.</td></tr>')+'</tbody></table></div></div>'+(unassigned?'<div class="fw-panel"><h3>Custos da planilha sem nome de peça</h3><p>Estas linhas informam tecido, cor, fornecedor e custos, mas não identificam o produto. Não serão associadas automaticamente a nenhuma ficha.</p><div class="fw-table-scroll"><table><thead><tr><th>Tecido</th><th>Cor</th><th>Fornecedor</th><th>Qtd.</th><th>Consumo</th><th>Tecido/peça</th><th>Facção/peça</th><th>Insumos/peça</th><th>Total/peça</th><th>Origem</th></tr></thead><tbody>'+unassigned+'</tbody></table></div></div>':'');
}
function budgetRows(month){
 const belongs=date=>String(date||'').slice(0,7)===month;
 const line=(description,reference,quantity,unit,price)=>({description,reference,quantity,unit,price,amount:Math.round(100*quantity*price)});
 const row=(type,order,lines)=>({type,order,lines,amount:lines.reduce((total,item)=>total+item.amount,0)});
 const fabrics=state.purchaseOrders.filter(order=>isConfirmedPurchase(order)&&belongs(order.ordered_date)).map(order=>row('Tecido',order,
  state.purchaseItems.filter(item=>item.purchase_order_id===order.id).map(item=>{
   const fabric=state.fabric.find(f=>f.id===item.fabric_id);
   return line(fabric?internalName(fabric):'Tecido sem cadastro disponível',fabric?[fabric.code,fabric.name,fabric.color_reference].filter(Boolean).join(' · '):item.fabric_id,n(item.ordered_m),'m',n(item.purchase_price_per_m));
  })
 ));
 const pieces=state.pieceOrders.filter(order=>order.status!=='CANCELADA'&&belongs(order.ordered_date)).map(order=>row('Peças prontas',order,[
  line(order.product_name,order.product_reference,n(order.ordered_pieces),'pç',n(order.unit_price))
 ]));
 return [...fabrics,...pieces];
}
function budgetOrderDetails({order,type,lines,amount},money){
 const supplier=state.suppliers.find(row=>row.id===order.supplier_id);
 const price=value=>value.toLocaleString('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:4});
 return '<details class="fw-catalog-edit" data-fw-detail-key="budget-'+esc(type)+'-'+esc(order.id)+'"><summary><b>OC '+esc(order.order_number)+'</b> · '+esc(supplier?.trade_name||supplier?.legal_name||'Fornecedor não informado')+' · '+type+' · '+money(amount)+'</summary>'+
 '<p>Emissão: '+esc(order.ordered_date.split('-').reverse().join('/'))+'</p>'+
 '<div class="fw-table-scroll"><table><thead><tr><th>Item comprado</th><th>Quantidade</th><th>Preço unitário</th><th>Subtotal</th></tr></thead><tbody>'+
 (lines.map(item=>'<tr><td><b>'+esc(item.description||'Peça sem descrição')+'</b><small>'+esc(item.reference||'')+'</small></td><td>'+br(item.quantity,3)+' '+item.unit+'</td><td>'+price(item.price)+'/'+item.unit+'</td><td>'+money(item.amount)+'</td></tr>').join('')||'<tr><td colspan="4">Sem itens vinculados.</td></tr>')+
 '</tbody><tfoot><tr><th colspan="3">Total da ordem</th><td><b>'+money(amount)+'</b></td></tr></tfoot></table></div></details>';
}
function budgetView(){
 const rows=budgetRows(state.budgetMonth);
 const budget=state.budgets.find(row=>row.month.slice(0,7)===state.budgetMonth);
 const ceiling=budget?Math.round(100*n(budget.ceiling_brl)):null;
 const committed=rows.reduce((sum,row)=>sum+row.amount,0);
 const money=value=>value==null?'—':(value/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
 const remaining=ceiling===null?null:ceiling-committed;
 const metrics=[['Teto mensal',money(ceiling)],['Compras comprometidas',money(committed)],[remaining<0?'Acima do teto':'Saldo do teto',money(remaining)]];
 return '<section class="fw-panel"><h3>Orçamento mensal de compras</h3><p>Compras de tecido e peças prontas pelo mês de emissão da ordem. Recebimentos parciais não são somados novamente. O custo de produção é consultado abaixo.</p>'+
 '<form data-fw-form="monthlyBudget"><label>Mês <input type="month" name="month" data-fw-budget-month required value="'+esc(state.budgetMonth)+'"></label><label>Teto (R$) <input type="number" name="ceiling" min="0" max="999999999999.99" step=".01" required value="'+(budget?esc(budget.ceiling_brl):'')+'"></label><button type="submit" '+(!state.loaded||state.budgetError?'disabled':'')+'>Salvar teto</button></form>'+
 (state.budgetError?'<p role="alert">Não foi possível carregar o teto mensal. Use Atualizar dados.</p>':'')+
 '<div class="fw-overview-grid">'+metrics.map(([label,value],index)=>index===1?
 '<a class="fw-overview-metric fw-budget-link" href="#fw-budget-orders" data-fw-budget-link><span>'+label+'</span><strong>'+(state.loaded?value:'—')+'</strong><small>Auditar compras</small></a>':
 '<article class="fw-overview-metric"><span>'+label+'</span><strong>'+(state.loaded&&!state.budgetError?value:'—')+'</strong></article>').join('')+'</div>'+
 '<details id="fw-budget-orders" data-fw-detail-key="budget-orders-'+esc(state.budgetMonth)+'"><summary>Ver ordens que compõem o valor</summary>'+
 (rows.map(row=>budgetOrderDetails(row,money)).join('')||'<p>'+(state.loaded?'Sem compras confirmadas neste mês.':'Aguardando dados.')+'</p>')+
 (rows.length?'<p><b>Total das ordens: '+money(committed)+'</b></p>':'')+'</details></section>';
}
function costView(){
 return costDashboard.view()+budgetView();
}


async function readInvoiceXML(file,scope=document){
 if(!file)return;const xml=new DOMParser().parseFromString(await file.text(),'application/xml');if(xml.querySelector('parsererror'))throw Error('XML da NF inválido');
 const text=(el,tag)=>el?.getElementsByTagName(tag)[0]?.textContent?.trim()||'';
 const emit=xml.getElementsByTagName('emit')[0],cnpj=text(emit,'CNPJ'),supplier=state.suppliers.find(s=>String(s.cnpj||'').replace(/\D/g,'')===cnpj),nf=text(xml,'nNF');
 state.invoiceLines=[...xml.getElementsByTagName('det')].map(det=>{const prod=det.getElementsByTagName('prod')[0],unit=text(prod,'uCom').toUpperCase(),code=text(prod,'cProd'),description=text(prod,'xProd');if(!['M','MT','METRO','METROS'].includes(unit))return null;
 const aliases=state.aliases.filter(a=>a.active!==false&&a.homologated&&a.supplier_id===supplier?.id&&a.supplier_item_code===code&&a.supplier_item_description===description);
 return {invoice_number:nf,supplier_id:supplier?.id||'',invoice_item_code:code,invoice_item_description:description,quantity_m:text(prod,'qCom'),purchase_price_per_m:text(prod,'vUnCom'),lot_code:text(det,'nLote'),fabric_id:aliases.length===1?aliases[0].fabric_id:''};}).filter(Boolean);
 const preview=scope.querySelector('[data-fw-invoice-preview]');if(preview)preview.innerHTML=state.invoiceLines.length?state.invoiceLines.map((r,i)=>'<p>'+esc(r.invoice_item_code+' — '+r.invoice_item_description)+' • '+br(r.quantity_m,3)+' m • R$ '+br(r.purchase_price_per_m,4)+'/m <button type="button" data-fw-invoice-line="'+i+'">Conferir entrada</button></p>').join(''):'Nenhum item em metros encontrado no XML. Confira a unidade antes do lançamento.';
}

const addDays=serviceOrderDueDate;
function stockPanelGroup(heading){
 if(/Cadastrar referência de fornecedor|Referências comerciais por fornecedor|Relacionar códigos/.test(heading))return 'catalog';
 if(heading==='Fornecedor')return 'suppliers';
 if(['Ordens de compra de tecido','Compras de tecidos e produtos acabados','Acompanhamento geral dos pedidos de tecido'].includes(heading))return 'purchases';
 if(heading==='Registrar compra recebida / lote')return 'receipt';
 if(heading==='Lotes recebidos e aprovação')return 'lots';
 return 'stock';
}
function factionStockPosition(counts=state.factionCounts,error=state.factionCountsError,manual=false){
 const title='<h3>Estoque físico na facção</h3>';
 const wrap=body=>'<section class="fw-panel">'+title+body+'</section>';
 if(error)return wrap('<p role="status">Posição da facção indisponível. Use Atualizar dados para tentar novamente.</p>');
 if(!state.loaded)return wrap('<p>Aguardando dados.</p>');
 const latest=counts[0];
 if(!latest)return wrap('<p>Nenhuma posição informada.</p>');
 const rows=counts.filter(row=>row.source_key===latest.source_key);
 const total=rows.reduce((sum,row)=>sum+n(row.physical_m),0);
 const date=latest.reported_on.split('-').reverse().join('/');
 return wrap('<p>Posição informada em '+esc(date)+' · '+br(total,3)+' m informados como saldo físico.</p><p>'+(manual?'Contagem física registrada. Consulte o saldo atual nos lotes abaixo, após vincular o saldo de abertura.':'A posição física substitui os lotes antigos como referência de estoque. Na previsão de compra, só entram os tecidos vinculados a um padrão GAO.')+'</p><div class="fw-scroll" style="overflow:auto"><table><thead><tr><th>Tecido</th><th>Fornecedor ou marca</th><th>Largura</th><th>Saldo físico informado</th><th>Situação</th></tr></thead><tbody>'+rows.map(row=>'<tr><td>'+esc(row.material)+'</td><td>'+esc(row.supplier_or_brand||'—')+'</td><td>'+(row.width_m==null?'—':br(row.width_m,3)+' m')+'</td><td>'+(row.physical_m==null?'Pendente':br(row.physical_m,3)+' m')+'</td><td>'+(row.physical_m==null?'Conferir valor informado ('+br(row.reported_m,3)+' m)':'Informado')+'</td></tr>').join('')+'</tbody></table></div>');
}
function stockPanels(mode){
 if(mode==='lots')return stockLotsView();
 const t=document.createElement('template');t.innerHTML=stockView();
 if(mode==='receipt'){
  const form=t.content.querySelector('[data-fw-form="receipt"]');
  const labels={fabric_id:'Tecido homologado',supplier_id:'Fornecedor',lot_code:'Lote recebido',invoice_number:'Número da NF',invoice_item_code:'Código na NF',invoice_item_description:'Descrição na NF',invoice_color_reference:'Referência na NF',invoice_quality_code:'Qualidade na NF',quantity_m:'Quantidade recebida (m)',purchase_price_per_m:'Preço do tecido (R$/m)',freight_cost:'Frete (R$)',other_cost:'Outros custos (R$)',received_date:'Data do recebimento'};
  for(const input of [...form.querySelectorAll('input:not([type="checkbox"]),select')]){const label=document.createElement('label');label.className='fw-field';label.textContent=labels[input.name]||input.name;input.before(label);label.appendChild(input);}
 }
 return [...t.content.children].filter(el=>stockPanelGroup(el.querySelector('h3')?.textContent||'')===mode).map(el=>el.outerHTML).join('')+
 (mode==='suppliers'?supplierListView():'');
}
function lotRemovalState(id){
 const lot=state.lots.find(row=>row.id===id);
 if(!lot)throw Error('Lote não encontrado. Atualize os dados.');
 const moves=state.moves.filter(row=>row.lot_id===id);
 const onhand=Math.round(moves.reduce((sum,row)=>sum+n(row.stock_delta_m),0)*1000)/1000;
 const reserved=Math.round(moves.reduce((sum,row)=>sum+n(row.reserved_delta_m),0)*1000)/1000;
 const lastRemoval=moves.find(row=>String(row.idempotency_key||'').startsWith('lot-exclude:')&&!moves.some(other=>other.idempotency_key==='lot-restore:'+row.id));
 return {lot,onhand,reserved,lastRemoval};
}
function lotActions(id){
 if(!state.canManagePurchases||!state.canOperateFaction)return '';
 const {onhand,reserved,lastRemoval}=lotRemovalState(id);
 if(onhand===0&&lastRemoval)return '<button type="button" data-fw-restore-lot="'+esc(id)+'">Restaurar saldo excluído</button><small>Excluído do disponível · histórico preservado</small>';
 if(onhand<=0)return '<small>Sem saldo disponível</small>';
 return '<button type="button" data-fw-exclude-lot="'+esc(id)+'" '+(reserved!==0?'disabled title="Libere as reservas deste lote antes de excluir o saldo"':'')+'>Excluir do disponível</button>'+(reserved!==0?'<small>Há reserva vinculada. Libere-a antes de excluir.</small>':'');
}
async function changeLotAvailability(id,restore=false,request,reason,expected){
 if(!state.canManagePurchases||!state.canOperateFaction)throw Error('Sem permissão para ajustar o estoque.');
 const {lot,onhand,reserved,lastRemoval}=lotRemovalState(id);
 if(restore){
  if(onhand!==0||!lastRemoval)throw Error('O saldo mudou. Atualize os dados antes de restaurar.');
 }else{
  if(onhand<=0||reserved!==0)throw Error('O lote precisa ter saldo e estar sem reservas para excluir.');
  if(expected!==onhand)throw Error('O saldo mudou. Atualize os dados e confira novamente.');
  if(!reason?.trim())throw Error('Informe o motivo da exclusão.');
 }
 return rpc('fabric_post_stock_movement',{p_organization_id:state.org,p_lot_id:lot.id,
  p_movement_type:restore?'AJUSTE_ENTRADA':'AJUSTE_SAIDA',p_quantity_m:restore?n(lastRemoval.quantity_m):onhand,
  p_order_item_id:null,p_idempotency_key:restore?'lot-restore:'+lastRemoval.id:'lot-exclude:'+request,
  p_notes:restore?'Restauração do saldo excluído · movimento '+lastRemoval.id:'Exclusão do disponível · '+reason.trim()});
}
function openLotAvailability(id,restore=false){
 if(!state.canManagePurchases||!state.canOperateFaction)return;
 const {lot,onhand,lastRemoval}=lotRemovalState(id),quantity=restore?n(lastRemoval?.quantity_m):onhand;
 const dialog=purchasePopup(null,'lot-adjust',id,restore?'Restaurar saldo do lote':'Excluir lote do disponível',
  '<p><b>'+esc(lot.lot_code)+'</b> · NF '+esc(lot.invoice_number||'não informada')+' · '+br(quantity,3)+' m</p>'+
  '<p>A ação registra um ajuste de estoque. A nota fiscal, o recebimento e o pedido de compra continuam no histórico; ela não cancela a compra nem o financeiro.</p>'+
  '<form data-fw-lot-availability>'+(restore?'':'<label class="fw-field">Motivo da exclusão<textarea name="reason" required rows="2"></textarea></label>')+
  purchasePopupError+'<button type="submit">'+(restore?'Confirmar restauração':'Confirmar exclusão do disponível')+'</button><button type="button" data-fw-po-close>Cancelar</button></form>');
 const request=uid();let saved=false;
 dialog.querySelector('form').addEventListener('submit',async event=>{
  event.preventDefault();event.stopPropagation();if(dialog.dataset.saving==='true')return;
  dialog.dataset.saving='true';const buttons=[...dialog.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);
  const error=dialog.querySelector('[data-fw-po-error]');error.hidden=true;
  try{
   if(!saved){await changeLotAvailability(id,restore,request,dialog.querySelector('[name="reason"]')?.value,onhand);saved=true;}
   await reload();render();dialog.close();dialog.remove();window.dispatchEvent(new Event('gao-production-updated'));
  }catch(err){error.textContent=(saved?'Ajuste salvo; tente atualizar a lista. ': '')+(err.message||String(err));error.hidden=false;}
  finally{dialog.dataset.saving='false';buttons.forEach(b=>b.disabled=false);}
 });
}
function stockLotsView(){
 const groups=new Map();for(const lot of state.lots){const key=String(lot.invoice_number||'Sem NF')+'|'+String(lot.supplier_id||'');if(!groups.has(key))groups.set(key,[]);groups.get(key).push(lot);}
 return '<div class="fw-panel"><h3>Lotes por nota fiscal</h3><p>Abra uma nota para consultar seus tecidos, quantidades, custos e situação da qualidade.</p><label>Buscar nota ou tecido<input type="search" data-fw-lots-search placeholder="NF, lote, tecido ou referência"></label>'+([...groups.values()].map(lots=>{
 const supplier=state.suppliers.find(x=>x.id===lots[0].supplier_id),pending=lots.filter(l=>l.quality_status==='PENDENTE').length;
 const search=lots.map(l=>{const f=state.fabric.find(x=>x.id===l.fabric_id);return [l.invoice_number,l.lot_code,f?.name,f?.code,f?.color_reference].join(' ')}).join(' ').toLocaleLowerCase('pt-BR');
 return '<details class="fw-po-order" data-fw-lots-row data-search="'+esc(search)+'"><summary><b>NF '+esc(lots[0].invoice_number||'não informada')+' • '+esc(supplier?.trade_name||supplier?.legal_name||'Fornecedor não informado')+'</b><span class="fw-order-meter">'+lots.length+' lote(s) • '+br(lots.reduce((a,l)=>a+n(l.quantity_received_m),0),3)+' m • '+pending+' aguardando inspeção</span></summary><div class="fw-table-scroll"><table><thead><tr><th>Tecido / cor / Q</th><th>Lote</th><th>Recebido</th><th>Saldo atual</th><th>Custo efetivo</th><th>Qualidade</th><th>Ação</th></tr></thead><tbody>'+lots.map(l=>{const f=state.fabric.find(x=>x.id===l.fabric_id);return '<tr><td>'+esc(f?.name||'—')+'<small>'+esc(f?.color||'')+' • Ref. '+esc(f?.color_reference||'—')+' • Q'+esc(f?.quality_code||'—')+'</small></td><td>'+esc(l.lot_code)+'</td><td>'+br(l.quantity_received_m,3)+' m</td><td>'+br(lotRemovalState(l.id).onhand,3)+' m</td><td>R$ '+br(l.effective_price_per_m,4)+'/m</td><td>'+esc(l.quality_status)+'</td><td><button type="button" data-fw-open-lot-quality="'+l.id+'">Ver avaliação</button>'+lotActions(l.id)+'</td></tr>'}).join('')+'</tbody></table></div></details>';
 }).join('')||'<p>Nenhum lote recebido.</p>')+'</div>';
}

function trackingReconciled(row){
 const records=state.reconciliations.filter(r=>r.tracking_id===row.id);
 return records.length>0&&records.some(r=>n(r.reserved_m)+n(r.consumed_m)>0)&&records.every(r=>{const x=r.tracking_snapshot;return x&&x.quantity===row.quantity&&x.delivered===row.delivered&&x.cut_status===row.cut_status&&x.product_reference===row.product_reference;});
}
function reconciliationStockPlan(row,values={}){
 const recipes=state.recipes.filter(r=>r.active&&r.product_reference===row.product_reference);
 if(recipes.length!==1)return null;
 const recipe=recipes[0],fabric=state.fabric.find(f=>f.id===recipe.fabric_id),own=state.reconciliations.filter(r=>r.tracking_id===row.id);
 const balances=liveBalances().filter(l=>l.quality_status==='APROVADO'&&fabricMatches(l.fabric_id,recipe.fabric_id));
 const recorded=balances.reduce((a,l)=>a+l.onhand,0),reserved=balances.reduce((a,l)=>a+l.reserved,0);
 const recoverable=own.filter(r=>balances.some(l=>l.id===r.lot_id)).reduce((a,r)=>a+n(r.reserved_m)+n(r.consumed_m)-n(r.returned_m),0);
 const needed=Math.max(n(row.quantity)*n(recipe.consumption_m_per_piece),n(values.reserved_m)+n(values.consumed_m)-n(values.returned_m));
 const incoming=state.purchaseItems.filter(i=>fabricMatches(i.fabric_id,recipe.fabric_id)&&state.purchaseOrders.some(o=>o.id===i.purchase_order_id&&o.status!=='CANCELADA'&&o.logistics_stage!=='COTACAO')).reduce((a,i)=>a+Math.max(0,n(i.ordered_m)-n(i.received_m)),0);
 const available=Math.max(0,recorded-reserved+recoverable),missing=Math.max(0,Math.round((needed-available-incoming)*1000)/1000);
 return {fabric,recorded,reserved,available,needed,incoming,missing};
}
function updateReconciliationPlan(dialog){
 const row=state.tracking.find(r=>r.id===dialog.dataset.fwReconciliation),values=Object.fromEntries(['reserved_m','consumed_m','returned_m'].map(k=>[k,dialog.querySelector('[name="'+k+'"]').value]));
 const plan=reconciliationStockPlan(row,values),box=dialog.querySelector('[data-fw-stock-plan]');if(!box)return;
 box.innerHTML=plan?'<b>Previsão desta programação: '+br(plan.needed,3)+' m</b><p>Saldo registrado: '+br(plan.recorded,3)+' m • Reservas registradas: '+br(plan.reserved,3)+' m • Compras confirmadas a receber: '+br(plan.incoming,3)+' m</p><p><b>Estimativa de tecido a comprar: '+br(plan.missing,3)+' m</b></p><small>Estimativa com os registros atuais; confira as demais programações e conciliações antes de fechar a compra. O pedido só é registrado após sua confirmação.</small>'+(plan.missing>0?'<p><button type="button" data-fw-shortage-order>Preparar pedido dos '+br(plan.missing,3)+' m faltantes</button></p>':''):'Vincule a ficha técnica para calcular a necessidade em metros.';
}
function openShortageOrder(origin){
 const row=state.tracking.find(r=>r.id===origin.dataset.fwReconciliation),values=Object.fromEntries(['reserved_m','consumed_m','returned_m'].map(k=>[k,origin.querySelector('[name="'+k+'"]').value])),plan=reconciliationStockPlan(row,values);if(!plan||plan.missing<=0)return;
 return openFabricPurchaseDraft(plan,row,origin);
}
function purchaseCreateForm(suppliers){
 const options=suppliers.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.trade_name||s.legal_name)+'</option>').join('');
 return '<form data-fw-form="purchaseOrder"><div class="fw-po-fields">'+
  '<label class="fw-field">Fornecedor<select name="supplier_id" required><option value="">Selecione o fornecedor</option>'+options+'</select></label>'+
  '<label class="fw-field">Código da OC<input name="order_number" value="Gerado automaticamente ao salvar" readonly disabled></label>'+
  '<label class="fw-field">Data do pedido<input name="ordered_date" type="date" value="'+localDay(new Date().toISOString())+'" required></label>'+
  '<label class="fw-field">Previsão de entrega<input name="expected_date" type="date"></label>'+
  purchasePaymentFields()+'<label class="fw-field fw-po-notes">Observação (opcional)<textarea name="notes" rows="2"></textarea></label></div>'+
  '<div data-fw-po-lines>'+poLineHtml()+'</div>'+purchasePopupError+
  '<div class="fw-po-actions"><button type="button" data-fw-add-po-line>Adicionar tecido/cor</button><button type="submit">Registrar pedido de tecido</button><button type="button" data-fw-po-close>Cancelar</button></div></form>';
}
function openFabricPurchaseDraft(plan,row,origin=null){
 return openPurchaseCreate({plan,row,origin});
}
function openPurchaseCreate({root,plan,row,origin,kind}){
 if(!state.canManagePurchases)return;
 if(!plan&&!kind){
  const chooser=purchasePopup(root,'choose','','Novo pedido de compra','<p>O que você vai comprar?</p><label class="fw-field">Tipo de compra<select data-fw-purchase-kind><option value="">Selecione o tipo</option><option value="TECIDO">Tecido · quantidade em metros</option><option value="PRODUTO_ACABADO">Produto acabado · quantidade em peças</option></select></label>');
  chooser.querySelector('[data-fw-purchase-kind]').addEventListener('change',event=>{
   const selected=event.target.value;if(!selected)return;
   chooser.close();chooser.remove();
   if(selected==='PRODUTO_ACABADO')buying.newReadyPurchase();
   else openPurchaseCreate({root,kind:'TECIDO'});
  });
  return chooser;
 }
 const suppliers=state.suppliers.filter(s=>s.active!==false&&(!plan||
  purchaseReferenceChoices(state.fabric,plan.fabric.standard_id,s.id).length>0));
 const hint=plan?(plan.missing==null?internalName(plan.fabric)+' · Informe a quantidade do pedido.':
  internalName(plan.fabric)+' · Sugestão de '+br(plan.missing,3)+' m. Confira os dados antes de registrar.'):'O pedido será registrado como confirmado em Já pedido.';
 const dialog=purchasePopup(root,'create','','Novo pedido de compra','<p>'+esc(hint)+'</p>'+purchaseCreateForm(suppliers));
 const form=dialog.querySelector('form');
 if(plan){
  form.querySelector('[data-fw-purchase-standard]').value=plan.fabric.standard_id||'';
  form.querySelector('[name="ordered_m"]').value=plan.missing??'';
  form.querySelector('[name="notes"]').value=plan.missing==null?(row.product_name||''):
   'Necessidade estimada da programação '+(row.source_item||'')+' • '+row.product_name;
  if(suppliers.length===1)form.querySelector('[name="supplier_id"]').value=suppliers[0].id;
 }
 refreshPurchaseReferences(form);
 form.querySelector('[name="supplier_id"]').focus();
 let saved;
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  event.stopPropagation();
  if(dialog.dataset.saving==='true')return;
  const buttons=[...dialog.querySelectorAll('button')],action=form.querySelector('[type="submit"]');
  const error=form.querySelector('[data-fw-po-error]');let number='';
  dialog.dataset.saving='true';
  buttons.forEach(button=>button.disabled=true);
  error.hidden=true;
  try{
   saved??=await submit(form);
   number=saved.order_number||state.purchaseOrders.find(order=>order.id===saved.purchase_order_id)?.order_number||'';
   await reload();
   const panel=dialog.purchaseRoot;
   if(panel?.isConnected){
    refreshPurchaseWindows(panel,saved.purchase_order_id);
    const notice=panel.querySelector('[data-fw-purchase-notice]');
    notice.textContent='Pedido '+number+' registrado.';
    notice.hidden=false;
   }else render();
   if(origin?.isConnected)updateReconciliationPlan(origin);
   dialog.close();
   window.dispatchEvent(new Event('gao-production-updated'));
  }catch(err){
   error.textContent=saved?'Pedido '+number+' registrado. A lista ainda precisa ser atualizada.':err.message||String(err);
   error.hidden=false;
   if(saved){
    for(const control of form.elements)control.disabled=true;
    action.textContent='Atualizar lista de pedidos';
   }
  }finally{
   dialog.dataset.saving='false';
   for(const button of buttons)button.disabled=Boolean(saved&&button.matches('[data-fw-add-po-line],[data-fw-remove-po-line]'));
  }
 });
}
function reconciliationLine(row,allocation={}){
 const recipes=state.recipes.filter(r=>r.active&&r.product_reference===row.product_reference);
 const lots=liveBalances().filter(l=>l.quality_status==='APROVADO'&&recipes.length===1&&fabricMatches(l.fabric_id,recipes[0].fabric_id));
 const fabric=recipes.length===1?state.fabric.find(f=>f.id===recipes[0].fabric_id):null;
 const standard=state.standards.find(s=>s.id===fabric?.standard_id);
 const heading=standard?.name||fabric?.name||'Tecido ainda não vinculado';
 const recorded=lots.reduce((sum,l)=>sum+l.onhand,0),reserved=lots.reduce((sum,l)=>sum+l.reserved,0);
 return '<div data-fw-allocation class="fw-panel"><div class="fw-piece-summary"><small>Tecido padrão GAO vinculado à peça</small><b>'+esc(heading)+'</b><small>'+esc(standard?.code||fabric?.code||'')+'</small></div><p><b>Saldo total registrado: '+br(recorded,3)+' m</b> • Reservado: '+br(reserved,3)+' m</p><p>Informe os totais deste tecido. O sistema distribui automaticamente entre as compras mais antigas, preservando a origem e o custo. O saldo ainda está sujeito às conciliações pendentes.</p>'+[['reserved_m','Reservado ainda não cortado (m)'],['consumed_m','Total retirado para corte (m)'],['returned_m','Sobra já devolvida ao estoque (m)']].map(([k,label])=>'<label class="fw-field">'+label+'<input name="'+k+'" type="number" min="0" step=".001" value="'+esc(Math.round(n(allocation[k])*1000)/1000)+'" required></label>').join('')+'</div>';
}
function openReconciliation(id){
 const row=state.tracking.find(r=>r.id===id);if(!row)return;
 const records=state.reconciliations.filter(r=>r.tracking_id===id),totals=Object.fromEntries(['reserved_m','consumed_m','returned_m'].map(k=>[k,records.reduce((sum,r)=>sum+n(r[k]),0)]));
 if(!records.length){const plan=reconciliationStockPlan(row);if(plan)totals.reserved_m=Math.min(plan.needed,plan.available);}
 const dialog=document.createElement('dialog');dialog.className='fw-recipe-dialog';dialog.dataset.fwReconciliation=id;
 dialog.innerHTML='<header class="fw-modal-head"><h2>Conciliar tecido com a facção</h2><button type="button" data-fw-reconcile-close aria-label="Fechar">×</button></header><div class="fw-panel"><b>'+esc(row.source_item+' • '+row.product_name)+'</b><p>'+br(row.quantity-row.delivered,0)+' peças pendentes • corte '+esc(row.cut_status)+'. A reserva prevista já vem preenchida. Altere apenas se houver consumo real ou sobra a registrar.</p><div data-fw-reconciliation-error class="fw-error" role="alert" hidden></div><form data-fw-reconciliation-form><div data-fw-allocations style="width:100%">'+reconciliationLine(row,totals)+'</div><div data-fw-stock-plan class="fw-piece-summary" style="width:100%"></div><label class="fw-field">Conferência realizada<input name="notes" required value="'+esc(records[0]?.notes||'')+'" placeholder="Data da contagem, corte ou documento conferido"></label><label><input type="checkbox" required> Confirmei os metros físicos deste tecido para esta programação</label><button type="submit">Salvar conciliação</button><button type="button" data-fw-reconcile-close>Cancelar</button></form></div>';
 if(state.recipes.filter(r=>r.active&&r.product_reference===row.product_reference).length!==1){dialog.querySelector('[data-fw-allocations]').insertAdjacentHTML('beforebegin','<p class="fw-error">Primeiro vincule o tecido e o consumo desta peça na ficha técnica. <button type="button" data-fw-reconcile-recipe="'+esc(row.product_reference||'')+'">Vincular ficha técnica</button></p>');}
 updateReconciliationPlan(dialog);
 dialog.dataset.revision=records[0]?.revision||'';dialog.dataset.request=uid();document.body.appendChild(dialog);dialog.showModal();
 dialog.addEventListener('cancel',e=>{if(dialog.dataset.saving==='true')e.preventDefault();else dialog.remove();});
 dialog.querySelector('form').addEventListener('submit',async e=>{e.preventDefault();if(dialog.dataset.saving==='true')return;dialog.dataset.saving='true';const buttons=[...dialog.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);const error=dialog.querySelector('[data-fw-reconciliation-error]');error.hidden=true;
 try{const values=Object.fromEntries(['reserved_m','consumed_m','returned_m'].map(k=>['p_'+k,n(dialog.querySelector('[name="'+k+'"]').value)]));if(values.p_reserved_m+values.p_consumed_m<=0)throw Error('Não há reserva ou consumo para gravar. O planejamento e a falta de compra já são calculados automaticamente.');await rpc('fabric_reconcile_tracking_auto',{p_organization_id:state.org,p_tracking_id:id,...values,p_notes:dialog.querySelector('[name="notes"]').value,p_revision:dialog.dataset.request,p_expected_revision:dialog.dataset.revision||null});await reload();render();dialog.close();dialog.remove();}
 catch(err){error.textContent=err.message||String(err);error.hidden=false;}finally{dialog.dataset.saving='false';buttons.forEach(b=>b.disabled=false);}
 });
}
function fabricBuyingBalances(){
 const balances=liveBalances();
 const confirmedOrders=new Set(state.purchaseOrders.filter(order=>
  order.status!=='CANCELADA'&&order.logistics_stage!=='COTACAO'
 ).map(order=>order.id));
 return planningFabrics().map(fabric=>{
  const lots=balances.filter(lot=>lot.quality_status==='APROVADO'&&fabricMatches(lot.fabric_id,fabric.id));
  const recorded=lots.reduce((total,lot)=>total+lot.onhand,physicalFactionMeters(fabric));
  const reserved=lots.reduce((total,lot)=>total+lot.reserved,0);
  const incoming=state.purchaseItems.filter(item=>
   confirmedOrders.has(item.purchase_order_id)&&fabricMatches(item.fabric_id,fabric.id)
  ).reduce((total,item)=>total+Math.max(0,n(item.ordered_m)-n(item.received_m)),0);
  return {fabric,recorded,reserved,free:Math.max(0,recorded-reserved),incoming};
 });
}
function materialPurchasePlan(snapshot=buyingSnapshot()){
 const balances=liveBalances(),unlinked=[],demand=[];
 const cutComplete=row=>String(row.cut_status||'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase()==='CONCLUIDO';
 const source=(kind,name,ref,pieces,rate,meters,note)=>({kind,name,ref,pieces,rate,meters,note});
 const activeTracking=state.tracking.filter(r=>!/cancelad|conclu[ií]d|entregue/i.test(r.delivery_status||''));
 const trackingPending=activeTracking.filter(r=>n(r.quantity)>n(r.delivered)&&!trackingReconciled(r)),reconciliationPending=trackingPending.length>0;
 for(const x of snapshot){
  if(!forecastIncluded(x.produtoId||x.produtoNome))continue;
  if(n(x.pedidoReal)<=0&&!demandDrafts.has(String(x.produtoId||x.produtoNome)))continue;
  let quantity;try{quantity=demandQuantity(x)}catch{unlinked.push({row:x,reason:'Quantidade a pedir inválida'});continue;}
  if(!quantity&&!readyPieceCoverage(x).review)continue;
  const recipes=state.recipes.filter(r=>r.active&&r.product_reference===String(x.produtoId||x.produtoNome)&&n(r.consumption_m_per_piece)>0&&state.fabric.some(f=>f.id===r.fabric_id));
  const reason=!x.coverageReady?'Aguardando atualização dos pedidos em andamento':readyPieceCoverage(x).review?'Conferir recebimento já incorporado ao RFID':recipes.length===0?'Vincular tecido e consumo na ficha técnica':recipes.length>1?'Definir uma única ficha técnica ativa':'';
  if(reason){const link=materialLinkInfo(x.produtoId||x.produtoNome);unlinked.push({row:x,quantity,link,reason:!x.coverageReady?reason:recipes.length===0&&link?link.resolution_note:reason});continue;}
  const r=recipes[0],rate=n(r.consumption_m_per_piece);
  if(quantity>0)demand.push({fabricId:r.fabric_id,...source('Necessidade',x.produtoNome,x.produtoId,quantity,rate,quantity*rate,'Falta cobrir após a produção em andamento e as peças prontas a receber.')});
 }
 const pendingCut=activeTracking.filter(row=>!cutComplete(row)&&n(row.quantity)>n(row.delivered));
 const stockNote=row=>String(row.fabric_stock_note||'').trim().toLowerCase();
 const trackingToCut=pendingCut.filter(row=>!stockNote(row));
 const reservedCut=pendingCut.filter(row=>stockNote(row)==='em estoque');
 const unclassifiedCut=pendingCut.filter(row=>stockNote(row)&&stockNote(row)!=='em estoque');
 const trackingUnlinked=trackingToCut.filter(t=>state.recipes.filter(r=>r.active&&r.product_reference===t.product_reference&&n(r.consumption_m_per_piece)>0&&state.fabric.some(f=>f.id===r.fabric_id)).length!==1);
 for(const t of trackingUnlinked)unlinked.push({row:{produtoId:t.product_reference,produtoNome:t.product_name,pedidoReal:Math.max(0,n(t.quantity)-n(t.delivered))},quantity:Math.max(0,n(t.quantity)-n(t.delivered)),link:materialLinkInfo(t.product_reference),reason:'Programação sem ficha técnica única com tecido e consumo'});
 const fabrics=planningFabrics().map(f=>{
  const approved=balances.filter(l=>fabricMatches(l.fabric_id,f.id)&&l.quality_status==='APROVADO').reduce((sum,l)=>sum+l.onhand,physicalFactionMeters(f)),reserved=balances.filter(l=>fabricMatches(l.fabric_id,f.id)&&l.quality_status==='APROVADO').reduce((sum,l)=>sum+l.reserved,0);
  const sources=demand.filter(row=>fabricMatches(row.fabricId,f.id));
  const openOrders=state.orders.filter(order=>['ABERTA','PARCIAL','ENVIADA'].includes(order.status));
  for(const item of state.items.filter(item=>fabricMatches(item.fabric_id,f.id)&&openOrders.some(order=>order.id===item.order_id))){
   const order=openOrders.find(row=>row.id===item.order_id),stats=orderStats(item),rate=n(item.consumption_m_per_piece);
   const pieces=Math.max(0,n(item.ordered_pieces)-stats.accepted-stats.rejected);
   const sent=Math.max(0,stats.issued),meters=Math.max(0,Math.min(pieces*rate,n(item.ordered_pieces)*rate-sent));
   if(meters>0)sources.push(source('Ordem de serviço',item.product_name,order.order_number,pieces,rate,meters,br(sent,3)+' m já enviados · '+br(stats.accepted+stats.rejected,0)+' peças processadas.'));
  }
  for(const row of trackingToCut){
   if(trackingUnlinked.includes(row))continue;
   const recipe=state.recipes.find(rec=>rec.active&&rec.product_reference===row.product_reference&&n(rec.consumption_m_per_piece)>0&&state.fabric.some(fabric=>fabric.id===rec.fabric_id));
   if(!recipe||!fabricMatches(recipe.fabric_id,f.id))continue;
   const pieces=Math.max(0,n(row.quantity)-n(row.delivered)),rate=n(recipe.consumption_m_per_piece);
   const used=state.reconciliations.filter(record=>record.tracking_id===row.id).reduce((sum,record)=>sum+n(record.consumed_m)-n(record.returned_m),0);
   const meters=Math.max(0,Math.min(pieces*rate,n(row.quantity)*rate-used));
   if(meters>0)sources.push(source('Programação da facção',row.product_name,row.source_item||row.product_reference,pieces,rate,meters,br(row.delivered,0)+' peças entregues · '+br(used,3)+' m de consumo líquido conciliado.'));
  }
  const needed=sources.reduce((sum,row)=>sum+row.meters,0);
  const purchases=state.purchaseItems.filter(item=>fabricMatches(item.fabric_id,f.id)&&state.purchaseOrders.some(order=>order.id===item.purchase_order_id&&isConfirmedPurchase(order)&&['ABERTA','PARCIAL'].includes(order.status))).flatMap(item=>{
   const remaining=Math.max(0,n(item.ordered_m)-n(item.received_m));
   return remaining?[{number:state.purchaseOrders.find(order=>order.id===item.purchase_order_id)?.order_number,remaining}]:[];
  });
  const incoming=purchases.reduce((sum,row)=>sum+row.remaining,0);
  const activeItems=state.items.filter(i=>fabricMatches(i.fabric_id,f.id)&&['ABERTA','PARCIAL','ENVIADA'].includes(state.orders.find(o=>o.id===i.order_id)?.status));
  const coveredReserve=state.moves.filter(m=>activeItems.some(i=>i.id===m.order_item_id)&&balances.some(l=>l.id===m.lot_id&&fabricMatches(l.fabric_id,f.id))).reduce((a,m)=>a+n(m.reserved_delta_m),0)+state.reconciliations.filter(r=>trackingToCut.some(t=>t.id===r.tracking_id)&&balances.some(l=>l.id===r.lot_id&&fabricMatches(l.fabric_id,f.id))).reduce((a,r)=>a+n(r.reserved_m),0);
  const otherReserved=Math.max(0,reserved-coveredReserve);
  return {fabric:f,sources,purchases,factionMeters:physicalFactionMeters(f),recorded:approved,free:reconciliationPending?null:Math.max(0,approved-reserved),reserved,needed,incoming,otherReserved,projectedFree:Math.max(0,approved-needed-otherReserved),buy:state.factionCountsError||trackingUnlinked.length?null:Math.max(0,needed+otherReserved-approved-incoming)};
 }).sort((a,b)=>b.buy-a.buy);
 return {fabrics,unlinked,trackingPending,reconciliationPending,trackingUnlinked,reservedCut:reservedCut.reduce((sum,row)=>sum+n(row.quantity)-n(row.delivered),0),unclassifiedCut,alreadyCut:activeTracking.filter(cutComplete).reduce((sum,row)=>sum+Math.max(0,n(row.quantity)-n(row.delivered)),0)};
}
function fabricPurchaseEvidence(row){
 const meters=value=>br(value,3)+' m';
 const lines=row.sources.map(item=>'<details class="fw-catalog-edit"><summary><b>'+esc(item.name||'Peça sem descrição')+'</b> · '+esc(item.kind)+(item.ref?' · '+esc(item.ref):'')+' · '+meters(item.meters)+'</summary><p>'+br(item.pieces,0)+' peças × '+br(item.rate,4)+' m/peça = '+meters(item.pieces*item.rate)+'. '+esc(item.note)+' Saldo de tecido considerado: <b>'+meters(item.meters)+'</b>.</p></details>').join('');
 const purchases=row.purchases.map(item=>'<li>OC '+esc(item.number||'—')+' · '+meters(item.remaining)+' a receber</li>').join('');
 return '<details class="fw-catalog-edit" data-fw-detail-key="fabric-evidence-'+esc(row.fabric.id)+'"><summary>Ver origem dos metros</summary>'+lines+(lines?'':'<p>Sem peças vinculadas com tecido a consumir.</p>')+
  '<p><b>'+meters(row.needed)+'</b> das peças + <b>'+meters(row.otherReserved)+'</b> em outras reservas − <b>'+meters(row.recorded)+'</b> em estoque ('+meters(row.factionMeters)+' na facção e '+meters(row.recorded-row.factionMeters)+' nos lotes atuais) − <b>'+meters(row.incoming)+'</b> a receber = <b>'+(row.buy===null?'Compra não apurada':meters(row.buy)+' a comprar')+'</b>.</p>'+
  (purchases?'<ul>'+purchases+'</ul>':'')+'</details>';
}
function materialCoverageView(onlyShortages=false,plan=materialPurchasePlan()){
 const {fabrics,unlinked,trackingPending,reconciliationPending,alreadyCut,reservedCut,unclassifiedCut}=plan;
 const rows=(onlyShortages?fabrics.filter(row=>row.buy>0||row.buy===null):fabrics).map(r=>'<tr><td><b>'+esc(r.fabric.name)+'</b><small>'+esc(r.fabric.color||'')+' • '+esc(r.fabric.color_reference||'—')+'</small>'+fabricPurchaseEvidence(r)+'</td><td>'+br(r.needed+r.otherReserved,3)+' m'+(unlinked.length?' (parcial)':'')+'</td><td>'+br(r.recorded,3)+' m</td><td>'+br(r.incoming,3)+' m</td><td>'+br(r.projectedFree,3)+' m</td><td><b>'+(r.buy===null?'Não apurado':br(r.buy,3)+' m')+'</b>'+(r.buy>0?'<p><button type="button" data-fw-plan-purchase="'+esc(r.fabric.id)+'">Preparar pedido</button></p>':'')+'</td></tr>').join('');
 const warning=unlinked.length?'<div class="fw-error"><b>Cálculo parcial: '+unlinked.length+' item(ns) ainda não puderam ser convertidos em metros.</b> Confira as pendências abaixo. Esses itens não são considerados como necessidade zero.</div>':'';
 const pending=unlinked.length?'<div class="fw-panel"><h3>Pendências para calcular o tecido</h3><p>Estas quantidades são de peças, não de tecido. Falta resolver o vínculo para calcular os metros necessários.</p><button type="button" data-fw-tab="recipes">Abrir fichas técnicas</button><div class="fw-table-scroll"><table><thead><tr><th>Peça</th><th>Quantidade a pedir</th><th>Consumo vinculado</th><th>Metros previstos sem tecido definido</th><th>Conferência pendente</th><th>Ação</th></tr></thead><tbody>'+unlinked.map(({row,reason,link,quantity})=>'<tr><td>'+esc(row.produtoNome)+'<small>'+esc(row.produtoId||'')+'</small></td><td>'+br(quantity??row.pedidoReal,0)+' pç</td><td>'+(link?br(link.consumption,3)+' m/peça':'Sem fonte correspondente')+'</td><td>'+(link?br((quantity??n(row.pedidoReal))*link.consumption,3)+' m':'Não calculado')+'</td><td>'+esc(reason)+'</td><td>'+(link?'<button type="button" data-fw-link-recipe="'+esc(link.product_reference)+'">Conferir vínculo</button>':'')+'</td></tr>').join('')+'</tbody></table></div></div>':'';
 const reservedNote=reservedCut?'<div class="fw-note">'+br(reservedCut,0)+' peças aguardam corte com tecido já reservado (Em Estoque). Somente programações com Estoque Tecido em branco entram na apuração de compra.</div>':'';
 const stockNoteWarning=unclassifiedCut.length?'<div class="fw-note">'+unclassifiedCut.length+' linha(s) com situação de tecido a conferir: '+unclassifiedCut.map(row=>esc(row.source_item||row.product_name)+' · '+esc(row.fabric_stock_note)).join('; ')+'</div>':'';
 const reconciliation=alreadyCut?'<div class="fw-note">'+br(alreadyCut,0)+' peças aguardam entrega com corte concluído. Essas peças não geram nova compra de tecido.</div>':'';
 const trackingPanel=reconciliationPending?'<details class="fw-panel"><summary>Ajustar consumo real ou sobra (opcional)</summary><h3>Programação considerada automaticamente</h3><p>'+br(trackingPending.reduce((a,r)=>a+Math.max(0,n(r.quantity)-n(r.delivered)),0),0)+' peças pendentes. O planejamento acima já inclui estas peças. Abra um item somente para registrar uma diferença física.</p><div class="fw-table-scroll"><table><thead><tr><th>Item / peça</th><th>Cor / tamanho</th><th>Saldo de peças</th><th>Corte</th><th>Consumo previsto</th><th>Tecido / lote</th></tr></thead><tbody>'+trackingPending.map(r=>'<tr><td>'+esc(r.source_item)+' • '+esc(r.product_name)+'</td><td>'+esc(r.color||'—')+' / '+esc(r.size||'—')+'</td><td>'+br(Math.max(0,n(r.quantity)-n(r.delivered)),0)+' pç</td><td>'+esc(r.cut_status)+'</td><td>'+(materialLinkInfo(r.product_reference)?br(materialLinkInfo(r.product_reference).consumption,3)+' m/peça • '+br(Math.max(0,n(r.quantity)-n(r.delivered))*materialLinkInfo(r.product_reference).consumption,3)+' m previstos':'Consumo não vinculado')+'</td><td><button type="button" data-fw-reconcile="'+esc(r.id)+'">Ajustar uso real</button></td></tr>').join('')+'</tbody></table></div><button type="button" data-fw-tab="production">Abrir programação e facção</button></details>':'';
 return reservedNote+stockNoteWarning+reconciliation+warning+'<div class="fw-panel"><h3>Compra de tecido — planejamento automático</h3><p>Peças a pedir + tecido ainda previsto nas OS e programações − estoque físico vinculado e entradas posteriores − compras confirmadas a receber. Clique em Ver origem dos metros no tecido e depois na peça ou ordem para conferir a conta.</p><p><b>Previsão total a comprar: '+(fabrics.some(r=>r.buy===null)?'Não apurado':br(fabrics.reduce((sum,r)=>sum+n(r.buy),0),3)+' m')+(unlinked.length?' (parcial; há vínculos pendentes)':'')+'</b></p><p>Os saldos são projeções com os registros atuais. Corte concluído não é convertido automaticamente em consumo real.</p><div class="fw-table-scroll"><table><thead><tr><th>Tecido GAO</th><th>Uso previsto restante</th><th>Estoque considerado</th><th>Comprado a receber</th><th>Sobra projetada do estoque</th><th>Falta comprar</th></tr></thead><tbody>'+(rows||'<tr><td colspan="6">'+(onlyShortages?'Nenhum tecido com compra adicional apurada.':'Cadastre os tecidos para iniciar o cálculo.')+'</td></tr>')+'</tbody></table></div>'+(onlyShortages?'':'<button type="button" data-fw-tab="purchases">Consultar pedidos de compra</button>')+'</div>'+trackingPanel+'<details class="fw-panel"><summary>Conciliações registradas</summary>'+state.tracking.filter(trackingReconciled).map(r=>'<p>'+esc(r.source_item+' • '+r.product_name)+' <button type="button" data-fw-reconcile="'+esc(r.id)+'">Conferir / corrigir</button></p>').join('')+'</details>'+pending;
}

function trackingView(onlyTracking=null){return '<div class="fw-panel"><h3>Histórico migrado da facção</h3><p>Registros distintos preservados por linha de origem. Recebimentos históricos confirmados somente pelo Status Concluído.</p>'+state.tracking.filter(r=>!onlyTracking||r.id===onlyTracking).map(r=>'<details class="fw-catalog-edit"><summary>Item '+esc(r.source_item)+' — '+esc(r.product_name)+' / '+esc(r.size)+' — '+br(r.delivered,0)+' de '+br(r.quantity,0)+' entregues — '+esc(r.delivery_status)+' <small>origem: linha '+r.source_row+'</small></summary><form data-fw-form="tracking"><input type="hidden" name="id" value="'+r.id+'"><label>Peça no mapa<select name="product_reference"><option value="">Relacionar automaticamente pela descrição</option>'+ (window.GAO_LINEN_NEED_SNAPSHOT||[]).map(p=>'<option value="'+esc(p.produtoId)+'" '+(r.product_reference===String(p.produtoId)?'selected':'')+'>'+esc(p.produtoId+' • '+p.produtoNome)+'</option>').join('')+'</select></label><label>Corte<select name="cut_status">'+['PENDENTE','CONCLUIDO'].map(x=>'<option '+(r.cut_status===x?'selected':'')+'>'+x+'</option>').join('')+'</select></label><label>Entrega<select name="delivery_status">'+['PENDENTE','PARCIAL','CONCLUIDO'].map(x=>'<option '+(r.delivery_status===x?'selected':'')+'>'+x+'</option>').join('')+'</select></label><label>Recebido acumulado<input type="number" name="delivered" min="0" max="'+r.quantity+'" value="'+r.delivered+'"></label><label>Previsão<input type="date" name="expected_date" value="'+esc(r.expected_date||'')+'"></label><label>Recebido GAO<input type="date" name="received_date" value="'+esc(r.received_date||'')+'"></label><button>Salvar no sistema</button></form></details>').join('')+'</div>'}
function productionView(onlyItem=null,stage='all'){return '<div class="fw-panel"><h3>'+({all:'Reserva, corte e envio por OS',provision:'Reservas por ordem',cut:'Corte e envio por ordem'})[stage]+'</h3>'+state.items.filter(i=>!onlyItem||i.id===onlyItem).map(i=>{const order=state.orders.find(o=>o.id===i.order_id);if(!order||order.status==='CANCELADA'||(stage!=='all'&&order.status==='CONCLUIDA'))return '';const lots=liveBalances().filter(l=>fabricMatches(l.fabric_id,i.fabric_id)&&l.quality_status==='APROVADO');const options=lots.map(l=>'<option value="'+l.id+'">'+esc(l.lot_code)+' • NF '+esc(l.invoice_number||'—')+' • '+br(l.onhand,3)+' m / reservado '+br(l.reserved,3)+'</option>').join('');return '<details id="os-cut-'+i.id+'" class="fw-catalog-edit"><summary>OS '+esc(order?.order_number)+' • '+esc(i.product_name)+'</summary>'+(stage==='cut'?'':'<form data-fw-form="reserve"><input type="hidden" name="order_item_id" value="'+i.id+'"><select name="lot_id" required>'+options+'</select><input name="quantity_m" type="number" min=".001" step=".001" placeholder="Metros a reservar" required><button>Reservar tecido</button></form><form data-fw-form="release"><input type="hidden" name="order_item_id" value="'+i.id+'"><select name="lot_id" required>'+options+'</select><input name="quantity_m" type="number" min=".001" step=".001" placeholder="Metros para liberar" required><button>Liberar reserva não utilizada</button></form>')+(stage==='provision'?'':'<form data-fw-form="cut"><input type="hidden" name="order_item_id" value="'+i.id+'"><select name="lot_id" required>'+options+'</select><input name="consumed_m" type="number" min=".001" step=".001" placeholder="Metros efetivamente consumidos" required><input name="produced_pieces" type="number" min="1" step="1" placeholder="Peças cortadas" required><button>Concluir lote de corte</button></form>'+state.cuts.filter(c=>c.order_item_id===i.id).map(c=>{const l=state.lots.find(l=>l.id===c.lot_id),loss=Math.max(0,n(c.consumed_m)-n(c.produced_pieces)*n(i.consumption_m_per_piece));return '<div class="fw-panel"><b>Lote de corte '+esc(c.id.slice(0,8))+'</b><p>Tecido '+esc(l?.lot_code)+' • NF '+esc(l?.invoice_number)+' • '+br(c.produced_pieces,0)+' peças • '+br(c.consumed_m,3)+' m • perda '+br(loss,3)+' m ('+br(loss/n(c.consumed_m)*100,2)+'%) • R$ '+br(loss*n(l?.effective_price_per_m))+'</p>'+(c.sent_date?'<p>Enviado '+esc(c.sent_date)+' • previsão '+esc(c.expected_date)+'</p>':'<form data-fw-form="dispatch"><input type="hidden" name="id" value="'+c.id+'"><select name="supplier_id" required>'+supplierOptionList()+'</select><label>Envio<input name="sent_date" type="date" value="'+new Date().toISOString().slice(0,10)+'" required></label><label>Previsão (padrão +21 dias)<input name="expected_date" type="date"></label><input name="notes" placeholder="Justificativa se alterar prazo"><button>Enviar peças à facção</button></form>')+'</div>'}).join(''))+'</details>'}).join('')+'</div>'}

function formData(form){return Object.fromEntries(new FormData(form).entries())}
function val(d,k){return d[k]===''||d[k]===undefined?null:n(d[k])}
function ensureCatalogKey(value,ignoreId=''){
 const key=fabricCatalogVariantKey(value);
 const duplicate=state.fabric.find(f=>f.id!==ignoreId&&fabricCatalogVariantKey(f)===key);
 if(duplicate)throw Error('Esse código + referência de cor + Q já existe no catálogo. Edite o cadastro existente para evitar duplicidade.');
}
function aliasSignature(a){return fabricInvoiceAliasKey(a)}
async function saveAliasMapping(d,id=null){
 const payload={organization_id:state.org,fabric_id:d.fabric_id,supplier_id:d.supplier_id||null,supplier_item_code:String(d.supplier_item_code||'').trim(),supplier_item_description:String(d.supplier_item_description||'').trim(),invoice_color_reference:String(d.invoice_color_reference||'').trim().toUpperCase(),invoice_quality_code:String(d.invoice_quality_code||'').trim().toUpperCase().replace(/^Q/,''),source_invoice_number:String(d.source_invoice_number||'').trim()||null,notes:String(d.notes||'').trim()||null,homologated:Boolean(d.homologated),homologated_at:d.homologated?new Date().toISOString():null,homologated_by:d.homologated?state.session.user.id:null,active:d.active!==false,updated_at:new Date().toISOString(),updated_by:state.session.user.id};
 if(!payload.supplier_item_code&&!payload.supplier_item_description)throw Error('Informe o código ou a descrição exata que aparece na NF.');
 const duplicate=state.aliases.find(a=>a.id!==id&&aliasSignature(a)===aliasSignature(payload));
 if(duplicate){if(duplicate.fabric_id!==payload.fabric_id)throw Error('Este código/descrição da NF já está relacionado a outro tecido. Revise o vínculo antes de registrar o recebimento.');if(id)throw Error('Este vínculo já existe. Abra o vínculo existente para editar os dados.');id=duplicate.id;payload.homologated=payload.homologated||duplicate.homologated;}
 if(id)return api('/rest/v1/fabric_catalog_aliases?id=eq.'+encodeURIComponent(id)+'&organization_id=eq.'+state.org,{method:'PATCH',body:JSON.stringify(payload)});
 payload.created_by=state.session.user.id;return api('/rest/v1/fabric_catalog_aliases',{method:'POST',body:JSON.stringify(payload)});
}
async function createOrder(){
 const picks=[...document.querySelectorAll('[data-fw-demand]:checked')],snap=window.GAO_LINEN_NEED_SNAPSHOT||[];
 if(picks.some(p=>!forecastIncluded(p.dataset.fwDemand)))throw Error('A seleção inclui um produto fora da previsão automática. Atualize a lista.');
 const lines=picks.map(p=>{const x=snap.find(i=>String(i.produtoId||i.produtoNome)===p.dataset.fwDemand),r=state.recipes.find(q=>q.active&&q.product_reference===String(x?.produtoId||x?.produtoNome));if(!x||!r)throw Error('Cadastre ficha técnica ativa para todas as peças selecionadas.');if(!x.coverageReady)throw Error('Aguarde a atualização dos pedidos em andamento antes de gerar uma nova OS.');const lots=state.lots.filter(l=>fabricMatches(l.fabric_id,r.fabric_id));const planned=lots.reduce((a,l)=>a+n(l.effective_price_per_m)*n(l.quantity_received_m),0)/(lots.reduce((a,l)=>a+n(l.quantity_received_m),0)||1);return {source_item_key:String(x.produtoId||x.produtoNome),product_reference:String(x.produtoId||''),product_name:String(x.produtoNome||''),requested_pieces:demandRequestedPieces(x),recipe_id:r.id,planned_price_per_m:planned}});
 if(!lines.length)throw Error('Marque pelo menos uma peça com demanda e ficha técnica.');
 const result=await rpc('fabric_create_orders_for_demand',{p_organization_id:state.org,p_demand_as_of:(window.GAO_LINEN_NEED_SNAPSHOT||[])[0]?.asOf||new Date().toISOString().slice(0,10),p_lines:lines,p_idempotency_key:'fabric-demand-'+uid()});demandDrafts.clear();return result;
}
async function submit(form){
 const d=formData(form),table=form.dataset.fwForm;
 if(table==='recipe'&&form.dataset.editActive==='true')d.active=d.active==='on';
 if(table==='factionInventory'){
  const lines=[...form.querySelectorAll('[data-inventory-line]')].map(row=>Object.fromEntries(
   [...row.querySelectorAll('input')].map(input=>[input.dataset.field,input.value===''?null:
     input.type==='number'||input.dataset.field==='width_m'?Number(input.value):input.value])));
  return rpc('fabric_record_faction_inventory',{p_org:state.org,p_id:d.id,p_previous:d.previous||null,
   p_on:d.counted_on,p_notes:d.notes,p_lines:lines});
 }
 if(table==='paymentSchedule'){
  const values=String(d.payment_days||'').trim();
  const days=values?values.split(/\s*[/,]\s*/):[];
  if(days.length>24||days.some(day=>!/^\d{1,4}$/.test(day)||Number(day)>3650))throw Error('Informe até 24 prazos em dias, por exemplo 30/60/90.');
  if(!d.source_key||d.source_key.length>240)throw Error('Origem do pagamento inválida.');
  return api('/rest/v1/fabric_payment_schedule?on_conflict=organization_id,source_key',{method:'POST',
   headers:{Prefer:'resolution=merge-duplicates,return=minimal'},
   body:JSON.stringify({organization_id:state.org,source_key:d.source_key,invoice_date:d.invoice_date||null,payment_days:days.length?days.map(Number):null,updated_at:new Date().toISOString()})});
 }
 if(table==='monthlyBudget'){
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(d.month)||!/^\d{1,12}(?:\.\d{1,2})?$/.test(d.ceiling))throw Error('Informe o mês e um teto válido em reais.');
  return api('/rest/v1/fabric_monthly_budgets?on_conflict=organization_id,month',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify({organization_id:state.org,month:d.month+'-01',ceiling_brl:d.ceiling,updated_at:new Date().toISOString()})});
 }
 if(table==='standard'){const {id,...fields}=d;const material_kind=d.material_kind||'TECIDO';const payload={...fields,material_kind,unit:material_kind==='PRODUTO_ACABADO'?'PC':'M',organization_id:state.org,code:d.code.trim().toUpperCase(),name:d.name.trim(),width_m:val(d,'width_m'),gsm:val(d,'gsm'),updated_at:new Date().toISOString()};return api('/rest/v1/fabric_standards'+(id?'?id=eq.'+encodeURIComponent(id)+'&organization_id=eq.'+state.org:''),{method:id?'PATCH':'POST',body:JSON.stringify(payload)});}
 if(table==='standardReference'){
  const reference=state.fabric.find(item=>item.id===d.id);
  const supplierEditor=form.closest('[data-fw-supplier-editor]');
  if(!reference||reference.internal_only||(supplierEditor&&reference.supplier_id!==supplierEditor.dataset.fwSupplierEditor))throw Error('Referência comercial indisponível. Atualize os dados.');
  const approved=d.standard_link_approved==='on';
  const homologation=supplierEditor?{
   homologated:approved,
   homologated_at:approved?new Date().toISOString():null,
   homologated_by:approved?state.session.user.id:null
  }:{};
  return api('/rest/v1/fabric_catalog?id=eq.'+encodeURIComponent(d.id)+'&organization_id=eq.'+state.org,{method:'PATCH',body:JSON.stringify({standard_id:d.standard_id,supplier_id:d.supplier_id,standard_link_approved:approved,...homologation,updated_at:new Date().toISOString(),updated_by:state.session.user.id})});
 }
 if(table==='purchaseOrder'){
  const lines=[...form.querySelectorAll('[data-fw-po-line]')].map(row=>({fabric_id:row.querySelector('[name=fabric_id]')?.value,ordered_m:row.querySelector('[name=ordered_m]')?.value,purchase_price_per_m:row.querySelector('[name=purchase_price_per_m]')?.value}));
  if(!lines.length)throw Error('Adicione ao menos um tecido ao pedido.');
  for(const line of lines){const f=state.fabric.find(f=>f.id===line.fabric_id);if(!f||!purchaseReferenceChoices(state.fabric,f.standard_id,d.supplier_id).some(x=>x.id===line.fabric_id))throw Error('A referência precisa estar homologada para o padrão GAO e para o fornecedor selecionado.');}

  const open=state.purchaseItems.filter(i=>lines.some(l=>fabricMatches(l.fabric_id,i.fabric_id))&&n(i.ordered_m)>n(i.received_m)&&state.purchaseOrders.some(o=>o.id===i.purchase_order_id&&o.status!=='CANCELADA'));if(open.length&&!confirm('Já há '+open.length+' item(ns) de compra desse tecido com saldo a receber. Consulte pedidos e transporte para evitar duplicidade. Confirma um pedido adicional?'))throw Error('Novo pedido cancelado para conferir compras existentes.');
  form.dataset.request ||= uid();
  return rpc('fabric_create_purchase_order_with_payment',{p_organization_id:state.org,p_supplier_id:d.supplier_id,p_order_number:null,p_ordered_date:d.ordered_date||null,p_expected_date:d.expected_date||null,p_lines:lines.map(x=>({fabric_id:x.fabric_id,ordered_m:n(x.ordered_m),purchase_price_per_m:n(x.purchase_price_per_m)})),p_notes:d.notes||null,p_idempotency_key:'fabric-po-'+form.dataset.request,...purchasePaymentArgs(d)});
 }
 if(table==='fabric'){
  const payload={...d,organization_id:state.org,code:d.code.trim(),name:d.name.trim(),color_reference:d.color_reference.trim().toUpperCase(),quality_code:d.quality_code.trim().toUpperCase().replace(/^Q/,''),width_m:val(d,'width_m'),homologated:d.homologated==='on',standard_link_approved:table==='fabric'&&d.homologated==='on',homologated_at:d.homologated==='on'?new Date().toISOString():null,homologated_by:d.homologated==='on'?state.session.user.id:null};
  ensureCatalogKey(payload);return api('/rest/v1/fabric_catalog',{method:'POST',body:JSON.stringify(payload)});
 }
 if(table==='catalogEdit'){
  const payload={...d,standard_link_approved:d.homologated==='on'&&Boolean(state.fabric.find(f=>f.id===d.id)?.standard_link_approved),code:d.code.trim(),name:d.name.trim(),color_reference:d.color_reference.trim().toUpperCase(),quality_code:d.quality_code.trim().toUpperCase().replace(/^Q/,''),width_m:val(d,'width_m'),homologated:d.homologated==='on',homologated_at:d.homologated==='on'?new Date().toISOString():null,homologated_by:d.homologated==='on'?state.session.user.id:null,updated_at:new Date().toISOString(),updated_by:state.session.user.id};
  ensureCatalogKey(payload,d.id);return api('/rest/v1/fabric_catalog?id=eq.'+encodeURIComponent(d.id)+'&organization_id=eq.'+state.org,{method:'PATCH',body:JSON.stringify(payload)});
 }
 if(table==='aliasCreate'||table==='aliasEdit')return saveAliasMapping({...d,homologated:d.homologated==='on',active:table==='aliasCreate'||d.active==='on'},table==='aliasEdit'?d.id:null);
 if(table==='tracking'){const row=state.tracking.find(x=>x.id===d.id);const delivered=d.delivery_status==='CONCLUIDO'?row.quantity:n(d.delivered);if(delivered>row.quantity)throw Error('Entrega excede a quantidade do pedido');await api('/rest/v1/fabric_faction_tracking?id=eq.'+d.id+'&organization_id=eq.'+state.org,{method:'PATCH',body:JSON.stringify({product_reference:d.product_reference?.trim()||null,cut_status:d.cut_status,delivery_status:delivered===row.quantity?'CONCLUIDO':delivered>0?'PARCIAL':'PENDENTE',delivered,expected_date:d.expected_date||null,received_date:d.received_date||null,updated_at:new Date().toISOString()})});window.dispatchEvent(new Event('gao-production-updated'));return;}
 if(table==='cut'){if(!Number.isInteger(n(d.produced_pieces)))throw Error('Informe peças inteiras');return rpc('fabric_record_cut',{p_organization_id:state.org,p_order_item_id:d.order_item_id,p_lot_id:d.lot_id,p_consumed_m:n(d.consumed_m),p_produced_pieces:n(d.produced_pieces),p_key:uid()});}
 if(table==='release'&&state.canReserveFaction)return rpc('fabric_faction_reservation',{
  p_org:state.org,p_lot:d.lot_id,p_item:d.order_item_id,p_action:'LIBERA_RESERVA',p_meters:n(d.quantity_m),p_key:'release:'+(d.request||uid())
 });
 if(table==='release')return rpc('fabric_post_stock_movement',{p_organization_id:state.org,p_lot_id:d.lot_id,p_movement_type:'LIBERA_RESERVA',p_quantity_m:n(d.quantity_m),p_order_item_id:d.order_item_id,p_idempotency_key:'release:'+(d.request||uid()),p_notes:'Liberação de saldo reservado da OS'});
 if(table==='reserve')return rpc('fabric_post_stock_movement',{p_organization_id:state.org,p_lot_id:d.lot_id,p_movement_type:'RESERVA',p_quantity_m:n(d.quantity_m),p_order_item_id:d.order_item_id,p_idempotency_key:'reserve:'+uid(),p_notes:'Reserva de tecido para OS'});
 if(table==='dispatch'){const date=d.sent_date,expected=d.expected_date||addDays(date,21);if(expected!==addDays(date,21)&&!d.notes.trim())throw Error('Justifique a alteração do prazo de 21 dias');return api('/rest/v1/fabric_cut_batches?id=eq.'+d.id+'&organization_id=eq.'+state.org,{method:'PATCH',body:JSON.stringify({sent_date:date,expected_date:expected,supplier_id:d.supplier_id,notes:d.notes||null})});}
 if(table==='supplier'){
  const {id,...fields}=d;
  const payload={...fields,legal_name:d.legal_name.trim(),lead_days:val(d,'lead_days')};
  if(!payload.legal_name)throw Error('Informe a razão social do fornecedor.');
  if(id){
   return api('/rest/v1/fabric_suppliers?id=eq.'+encodeURIComponent(id)+'&organization_id=eq.'+state.org,{
    method:'PATCH',body:JSON.stringify({...payload,updated_at:new Date().toISOString(),updated_by:state.session.user.id})
   });
  }
  return api('/rest/v1/fabric_suppliers',{method:'POST',body:JSON.stringify({...payload,organization_id:state.org})});
 }
 if(table==='recipe'){if(d.fabric_id?.startsWith('standard:'))d.fabric_id=await rpc('fabric_internal_recipe_reference',{p_organization_id:state.org,p_standard_id:d.fabric_id.slice(9)});const {manual_extras_per_piece,...recipeData}=d;const existing=state.recipes.find(r=>r.id===form.dataset.recipeId)||state.recipes.find(r=>r.product_reference===d.product_reference&&r.fabric_id===d.fabric_id);return api('/rest/v1/fabric_product_recipes'+(existing?'?id=eq.'+encodeURIComponent(existing.id)+'&organization_id=eq.'+state.org:''),{method:existing?'PATCH':'POST',body:JSON.stringify({...recipeData,cost_reference_id:d.cost_reference_id||null,organization_id:state.org,consumption_m_per_piece:val(d,'consumption_m_per_piece'),faction_cost_per_piece:val(d,'faction_cost_per_piece')||0,label_cost_per_piece:val(d,'label_cost_per_piece')||0,rfid_cost_per_piece:val(d,'rfid_cost_per_piece')||0,extras_cost_per_piece:(val(d,'manual_extras_per_piece')||0)+(val(d,'label_cost_per_piece')||0)+(val(d,'rfid_cost_per_piece')||0)})});}
 if(table==='receipt'){if(d.invoice_item_code||d.invoice_item_description||d.invoice_color_reference||d.invoice_quality_code)await saveAliasMapping({fabric_id:d.fabric_id,supplier_id:d.supplier_id,supplier_item_code:d.invoice_item_code,supplier_item_description:d.invoice_item_description,invoice_color_reference:d.invoice_color_reference,invoice_quality_code:d.invoice_quality_code,source_invoice_number:d.invoice_number,homologated:d.invoice_alias_homologated==='on'},null);return rpc('fabric_record_receipt',{p_organization_id:state.org,p_fabric_id:d.fabric_id,p_supplier_id:d.supplier_id,p_lot_code:d.lot_code,p_invoice_number:d.invoice_number,p_quantity_m:val(d,'quantity_m'),p_purchase_price_per_m:val(d,'purchase_price_per_m'),p_freight_cost:val(d,'freight_cost')||0,p_other_cost:val(d,'other_cost')||0,p_received_date:d.received_date||null,p_idempotency_key:'fabric-receipt-'+d.fabric_id+'-'+d.lot_code.trim().toUpperCase().replace(/[^A-Z0-9]+/g,'-')+'-'+String(d.invoice_number||'semnf').trim().toUpperCase().replace(/[^A-Z0-9]+/g,'-')});}
}
async function ship(id){
 const item=state.items.find(i=>i.id===id),needed=n(item.ordered_pieces)*n(item.consumption_m_per_piece);
 const prior=state.moves.filter(m=>m.order_item_id===id&&m.movement_type==='ENVIO_FACCAO').reduce((a,m)=>a+n(m.quantity_m),0);
 const balance=liveBalances().filter(l=>fabricMatches(l.fabric_id,item.fabric_id)&&l.quality_status==='APROVADO');
 const lots=balance.filter(l=>l.onhand-l.reserved>0).sort((a,b)=>a.received_date.localeCompare(b.received_date));
 let remaining=Math.max(0,needed-prior);
 const available=lots.reduce((a,l)=>a+l.onhand-l.reserved,0);if(available+0.0005<remaining)throw Error('Saldo aprovado insuficiente. Disponível: '+br(available,3)+' m; faltam enviar '+br(remaining,3)+' m.');
 for(const lot of lots){const qty=Math.min(remaining,lot.onhand-lot.reserved);if(qty<=0)continue;const cumulative=Math.round((prior+needed-remaining+qty)*1000);await rpc('fabric_post_stock_movement',{p_organization_id:state.org,p_lot_id:lot.id,p_movement_type:'ENVIO_FACCAO',p_quantity_m:qty,p_order_item_id:item.id,p_idempotency_key:'fabric-ship-'+item.id+'-'+lot.id+'-'+cumulative,p_notes:'Envio para facção • '+item.product_name});remaining-=qty;if(remaining<=0.0005)break}
 if(remaining>0.0005)throw Error('O saldo mudou durante o envio. Clique em “Completar envio” para continuar com o saldo atualizado.');
}
async function returnForm(id,values=null){
 const item=state.items.find(x=>x.id===id);
 const shipments=state.moves.filter(x=>x.order_item_id===id&&x.movement_type==='ENVIO_FACCAO');
 const cuts=state.cuts.filter(c=>c.order_item_id===id);if(cuts.length&&!cuts.some(c=>c.sent_date))throw Error('Registre o envio das peças cortadas à facção antes do recebimento.');
 const accepted=values?values.accepted:prompt('Peças aceitas nesta entrega da facção:', '0');if(accepted===null)return;
 const rejected=values?values.rejected:prompt('Peças rejeitadas:', '0');if(rejected===null)return;
 const returned=values?values.returned:prompt('Metros de tecido que voltaram ao estoque:', '0');if(returned===null)return;
 const faction=values?values.faction:prompt('Custo da facção desta entrega (R$):', String(n(accepted)*n(item.faction_cost_per_piece)));if(faction===null)return;
 const extras=values?values.extras:prompt('Custo de aviamentos desta entrega (R$):', String(n(accepted)*n(item.extras_cost_per_piece)));if(extras===null)return;
 const notes=values?values.notes||'':prompt('Observação (opcional):','')||'';
 const prior=state.returns.filter(x=>x.order_item_id===id);
 let returnLeft=n(returned);
 const lots=shipments.map(m=>({lot_id:m.lot_id,remaining:n(m.quantity_m)-prior.filter(r=>r.lot_id===m.lot_id).reduce((s,r)=>s+n(r.returned_m),0)})).filter(x=>x.remaining>0);
 const allocations=[];
 for(const lot of lots){const qty=Math.min(returnLeft,lot.remaining);if(qty>0){allocations.push({...lot,qty});returnLeft-=qty}if(returnLeft<=0.0005)break}
 if(returnLeft>0.0005)throw Error('A sobra informada excede o tecido ainda enviado à facção.');
 if(n(returned)>0&&!allocations.length)throw Error('Não há lote disponível para registrar a sobra.');
 const entries=allocations.length?allocations:[{lot_id:null,qty:0}];
 let result;
 for(let index=0;index<entries.length;index++){
  const x=entries[index];
  result=await rpc('fabric_record_faction_return',{p_organization_id:state.org,p_order_item_id:id,p_lot_id:x.lot_id,p_accepted_pieces:index===0?n(accepted):0,p_rejected_pieces:index===0?n(rejected):0,p_returned_m:x.qty,p_faction_cost_amount:index===0?n(faction):0,p_extras_cost_amount:index===0?n(extras):0,p_notes:notes,p_idempotency_key:'fabric-return-'+id+'-'+(values?.requestId||new Date().toISOString().slice(0,16).replace(/[^0-9]/g,''))+'-'+index})
 }
 return result;
}
const screenHistory=[];
let dimensionScreen=directMovements?'movements':'map';
let restoringScreen=false;
function rememberScreen(){
 screenHistory.push({mode:state.mode,tab:state.tab,dimension:dimensionScreen,lot:state.qualityLot,invoice:state.qualityInvoice});
}
function changeWorkflowScreen(tab,lot=null,invoice=state.qualityInvoice){
 if(tab==='receipt'&&state.canEnterInvoice&&!state.canManagePurchases){
  state.invoiceCatalog=null;
  state.invoiceNotice='';
  state.invoiceCatalogError='';
  const organization=state.org;
  rpc('faction_receipt_catalog',{p_org:organization}).then(rows=>{
   if(state.org!==organization)return;
   state.invoiceCatalog=rows;
   if(state.tab==='receipt')render();
  }).catch(error=>{
   if(state.org!==organization)return;
   state.invoiceCatalogError=error.message||'Catálogo indisponível.';
   if(state.tab==='receipt')render();
  });
 }
 if(!state.mode||state.tab!==tab||state.qualityLot!==lot)rememberScreen();
 state.tab=tab;state.qualityLot=lot;state.qualityInvoice=invoice;
 setFlowMode(true);
 render();
}
function returnToScreen(){
 if(state.canViewInventory===false){state.tab='faction-desk';setFlowMode(true);render();return;}
 const previous=screenHistory.pop();
 if(!previous&&directFactionRoute){location.assign('/enxoval-tecidos');return;}
 if(!previous||previous.mode){
  state.tab=previous?.tab||'overview';
  state.qualityLot=previous?.lot||null;
  if(previous)state.qualityInvoice=previous.invoice;
  setFlowMode(true);
  render();
 }else{
  restoringScreen=true;
  try{
   const button=document.querySelector('.gao-textile-subnav [data-dimension-view="'+previous.dimension+'"]');
   if(button)button.click();
   else changeWorkflowScreen('overview');
  }finally{restoringScreen=false;}
 }
 const target=document.querySelector(state.mode?'#gao-fabric-flow .fw-head':'#gao-linen-risk-shell .lr150-return');
 target?.scrollIntoView({block:'start'});
 target?.querySelector('[data-fw-back]')?.focus({preventScroll:true});
}
function setFlowMode(enabled){
 state.mode=enabled;if(enabled)document.querySelectorAll('[data-dimension-view].active').forEach(b=>b.classList.remove('active'));

 const shell=document.querySelector('#gao-linen-risk-shell');
 const host=document.querySelector('#gao-fabric-flow');
 const button=document.querySelector('[data-fw-open]');
 shell?.classList.toggle('fw-mode',enabled);
 if(host)host.hidden=!enabled;
 if(button){button.classList.toggle('active',enabled);button.setAttribute('aria-pressed',String(enabled))}
}
const catalogStyle=document.createElement('style');catalogStyle.textContent='.fw-reference{border-top:1px solid #e1eaf3;margin-top:12px;padding:12px 0}.fw-catalog-edit summary small{display:block;color:#54708e;margin-top:5px}.fw-recipe-dialog select{max-width:100%}'+'.fw-default-cost{flex-basis:100%;font-size:13px;color:#54708e}.fw-default-cost small{display:block;line-height:1.5}.fw-default-cost button{margin-top:8px}'+'.fw-piece-summary{flex-basis:100%;padding:10px 12px;background:#edf5fc;border-radius:8px}.fw-piece-summary b,.fw-piece-summary small{display:block}.fw-piece-summary small{margin-top:4px;color:#54708e}.fw-recipe-sources{flex-basis:100%;border-top:1px solid #e1eaf3;padding:12px 0;margin-top:8px}.fw-recipe-sources summary{cursor:pointer;min-height:40px;display:flex;align-items:center;color:#315675;font-weight:700}.fw-recipe-sources .fw-source-picker{margin:12px 0}.fw-recipe-sources .fw-all-sources{font-size:13px}.fw-recipe-sources .fw-all-sources input{min-width:0;width:auto}.fw-recipe-dialog .fw-field[hidden]{display:none!important}'+'.fw-recipe-dialog{width:min(920px,calc(100vw - 24px));max-height:calc(100dvh - 32px);border:1px solid #b9d1e8;border-radius:16px;padding:0;background:#fff;color:#082d52;overflow:auto;box-shadow:0 24px 80px #082d5240}.fw-recipe-dialog::backdrop{background:#082d5280}.fw-modal-head{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:16px;position:sticky;top:0;z-index:1;background:#fff}.fw-modal-head h2{font-size:21px;margin:0}.fw-modal-head button{min-width:44px;min-height:44px}.fw-recipe-dialog .fw-panel{border:0;margin:0}.fw-recipe-dialog .fw-field{flex:1 1 220px;min-width:0}.fw-recipe-dialog .fw-field input,.fw-recipe-dialog .fw-field select{min-width:0;width:100%}.fw-recipe-dialog [hidden]{display:none!important}@media(max-width:600px){.fw-recipe-dialog{max-height:calc(100dvh - 16px)}.fw-recipe-dialog .fw-field{flex-basis:100%}}'+'.fw-demand-editor{display:flex;align-items:center;gap:6px;min-height:44px}.fw-demand-editor input{width:100px;min-width:80px;height:40px}.fw-panel button.fw-demand-reset{background:transparent;color:#315675;border:1px solid #b9d1e8;width:40px;height:40px;min-height:40px;padding:0;font-size:22px;line-height:1}.fw-panel button.fw-demand-reset:hover{background:#edf5fb}.fw-panel button.fw-demand-reset[hidden]{display:none!important}'+'.fw-cards.fw-po-summary{grid-template-columns:repeat(5,minmax(0,1fr))}.fw-cards.fw-po-summary article{padding:10px}.fw-field{display:flex;flex-direction:column;align-items:stretch!important;gap:5px}.fw-field input,.fw-field select{width:100%}@media(max-width:1000px){.fw-cards.fw-po-summary{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:600px){.fw-field{width:100%}.fw-cards.fw-po-summary{grid-template-columns:1fr}}.fw-po-order summary,.fw-new-order summary{cursor:pointer;padding:12px;border-radius:8px;background:#f3f8fd;min-height:44px}.fw-new-order{margin:12px 0}.fw-new-order form{padding:14px 0}.fw-order-meter{display:block;margin-top:6px;color:#54708e;font-size:13px}.fw-stock-child{margin-left:12px!important;width:calc(100% - 12px)!important}.fw-catalog-actions{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0 6px}.fw-catalog-actions button{min-height:40px}.fw-catalog-actions+details{margin-top:0}[data-fw-catalog-row][hidden]{display:none!important}';document.head.appendChild(catalogStyle);
function catalogModelValues(f){return Object.fromEntries(['code','name','fabric_type','composition','width_m'].map(k=>[k,f[k]??'']));}
function fillCatalogModel(id){
 const f=state.fabric.find(x=>x.id===id),form=document.querySelector('[data-fw-form="fabric"]');if(!f||!form)return;
 form.reset();for(const [key,value] of Object.entries(catalogModelValues(f)))form.elements.namedItem(key).value=value;
 form.scrollIntoView({behavior:'smooth',block:'center'});form.elements.namedItem('color').focus();
}
async function catalogAction(action,id){
 const f=state.fabric.find(x=>x.id===id);if(!f)throw Error('Tecido não encontrado. Atualize os dados.');
 if(action==='toggle'){
  if(f.active===false)ensureCatalogKey(f,id);
  return api('/rest/v1/fabric_catalog?id=eq.'+encodeURIComponent(id)+'&organization_id=eq.'+state.org,{method:'PATCH',body:JSON.stringify({active:f.active===false,updated_at:new Date().toISOString(),updated_by:state.session.user.id})});
 }
 if(action==='delete'){
  const linked=[state.lots,state.recipes,state.purchaseItems,state.items,state.aliases].some(rows=>rows.some(r=>r.fabric_id===id));
  if(linked)throw Error('Este tecido tem notas, estoque ou outros vínculos. Use Inativar para preservar o histórico.');
  return api('/rest/v1/fabric_catalog?id=eq.'+encodeURIComponent(id)+'&organization_id=eq.'+state.org,{method:'DELETE'});
 }
}
document.addEventListener('input',e=>{
 const reconciliation=e.target.closest('[data-fw-reconciliation]');if(reconciliation&&['reserved_m','consumed_m','returned_m'].includes(e.target.name))updateReconciliationPlan(reconciliation);
 if(e.target.name==='purchase_price_per_m')e.target.dataset.auto='false';

 if(e.target.matches('[data-fw-source-search]')){refreshRecipeSources(e.target.closest('form'));return;}

 if(e.target.matches('[data-fw-demand-quantity]')){
  const input=e.target,key=input.dataset.fwDemandQuantity;demandDrafts.set(key,input.value);
  const valid=input.value.trim()!==''&&Number.isSafeInteger(Number(input.value))&&Number(input.value)>=0;
  input.setCustomValidity(valid?'':'Informe uma quantidade inteira, igual ou maior que zero.');
  const row=input.closest('tr'),reset=row.querySelector('[data-fw-demand-reset]');if(reset)reset.hidden=valid&&Number(input.value)===Number(input.dataset.suggestion);
  const cell=row.querySelector('[data-fw-demand-meters]');if(cell)cell.textContent=!valid?'Quantidade inválida':input.dataset.hasRecipe==='true'?br(Number(input.value)*n(input.dataset.consumption),2)+' m':'Não calculado';return;
 }

 if(e.target.matches('[data-fw-purchase-search]')){filterPurchaseRows(e.target.closest('.fw-purchase-orders'));return;}
 if(e.target.matches('[data-fw-lots-search]')){const q=e.target.value.trim().toLocaleLowerCase('pt-BR');document.querySelectorAll('[data-fw-lots-row]').forEach(el=>{el.hidden=!el.dataset.search.includes(q)});return;}

 if(!e.target.matches('[data-fw-catalog-search]'))return;
 const q=e.target.value.trim().toLocaleLowerCase('pt-BR');document.querySelectorAll('[data-fw-catalog-row]').forEach(row=>{row.hidden=!row.dataset.search.includes(q)});
});
document.addEventListener('change',event=>{
 const input=event.target;
 if(input.matches('[data-fw-forecast-setting]'))void saveForecastSetting(input);
});
document.addEventListener('input',event=>{
 const input=event.target;
 if(!input.matches('[data-fw-forecast-search]'))return;
 const query=input.value.trim().toLocaleLowerCase('pt-BR');
 for(const row of input.closest('details').querySelectorAll('[data-fw-forecast-row]'))row.hidden=!row.dataset.search.includes(query);
});
document.addEventListener('click',async e=>{
 const excludeLot=e.target.closest('[data-fw-exclude-lot]');if(excludeLot){openLotAvailability(excludeLot.dataset.fwExcludeLot);return;}
 const restoreLot=e.target.closest('[data-fw-restore-lot]');if(restoreLot){openLotAvailability(restoreLot.dataset.fwRestoreLot,true);return;}

 const budgetLink=e.target.closest('[data-fw-budget-link]');
 if(budgetLink){
  e.preventDefault();
  const orders=budgetLink.closest('.fw-panel').querySelector('#fw-budget-orders');
  orders.open=true;
  orders.scrollIntoView({block:'start'});
  orders.querySelector('summary').focus({preventScroll:true});
  return;
 }
 const poClose=e.target.closest('[data-fw-po-close]');if(poClose){const dialog=poClose.closest('dialog');if(dialog.dataset.saving!=='true')dialog.close();return;}
 const supplierCard=e.target.closest('[data-fw-purchase-supplier]');if(supplierCard){openPurchaseSupplier(supplierCard);return;}
 const spendPurchase=e.target.closest('[data-fw-spend-purchase]');
 if(spendPurchase){openPurchaseOrder(spendPurchase.dataset.fwSpendPurchase,spendPurchase.closest('[data-spend-dashboard]'));return;}
 const purchaseView=e.target.closest('[data-fw-view-purchase]');if(purchaseView){openPurchaseOrder(purchaseView.dataset.fwViewPurchase,purchaseRoot(purchaseView));return;}
 const purchaseEdit=e.target.closest('[data-fw-edit-purchase]');if(purchaseEdit){openPurchaseEdit(purchaseEdit.dataset.fwEditPurchase,purchaseRoot(purchaseEdit));return;}
 const exclude=e.target.closest('[data-fw-exclude-po]');if(exclude){e.preventDefault();await excludePurchase(exclude);return;}
 const purchaseReport=e.target.closest('[data-fw-purchase-report],[data-fw-purchase-report-order],[data-fw-issue-selected]');if(purchaseReport){openPurchaseReport(purchaseReport);return;}
 const stage=e.target.closest('[data-fw-purchase-stage]');
 if(stage){purchaseStage(stage.closest('.fw-purchase-orders'),stage.dataset.fwPurchaseStage);return;}
 const newPurchase=e.target.closest('[data-fw-new-purchase]');
 if(newPurchase){openPurchaseCreate({root:purchaseRoot(newPurchase)});return;}
 const planPurchase=e.target.closest('[data-fw-plan-purchase]');if(planPurchase){const plan=materialPurchasePlan().fabrics.find(r=>r.fabric.id===planPurchase.dataset.fwPlanPurchase);if(plan?.buy>0)openFabricPurchaseDraft({fabric:plan.fabric,missing:plan.buy},{source_item:'Planejamento geral',product_name:plan.fabric.name});return;}
 if(e.target.closest('[data-fw-shortage-order]')){openShortageOrder(e.target.closest('[data-fw-reconciliation]'));return;}
 const reconcileRecipe=e.target.closest('[data-fw-reconcile-recipe]');if(reconcileRecipe){const d=reconcileRecipe.closest('dialog');d.close();d.remove();openRecipeDialog(reconcileRecipe.dataset.fwReconcileRecipe);return;}
 const receiveClose=e.target.closest('[data-fw-receive-close]');if(receiveClose){const d=receiveClose.closest('dialog');if(d.dataset.saving!=='true'){d.close();d.remove();}return;}
 const reconcile=e.target.closest('[data-fw-reconcile]');if(reconcile){openReconciliation(reconcile.dataset.fwReconcile);return;}
 const reconcileClose=e.target.closest('[data-fw-reconcile-close]');if(reconcileClose){const d=reconcileClose.closest('dialog');if(d.dataset.saving!=='true'){d.close();d.remove();}return;}
 const standardClose=e.target.closest('[data-fw-standard-close]');if(standardClose){const d=standardClose.closest('dialog');if(d.dataset.saving!=='true'){d.close();d.remove();}return;}
 for(const [selector,kind,key] of [['[data-fw-edit-supplier]','supplier','fwEditSupplier'],['[data-fw-edit-standard]','standard','fwEditStandard'],['[data-fw-map-reference]','reference','fwMapReference'],['[data-fw-standard-origin]','origin','fwStandardOrigin']]){const button=e.target.closest(selector);if(button){openStandardWindow(kind,button.dataset[key]);return;}}

 if(e.target.closest('[data-fw-unit-defaults]')){const form=e.target.closest('form'),cost=state.costReferences.find(c=>c.id===form.elements.namedItem('cost_reference_id').value);if(cost?.source_block==='VARIANTES'&&n(form.elements.namedItem('label_cost_per_piece').value)===0&&n(form.elements.namedItem('rfid_cost_per_piece').value)===0&&n(form.elements.namedItem('manual_extras_per_piece').value)===n(cost.extras_cost_per_piece)){form.elements.namedItem('manual_extras_per_piece').value=0;const note=form.querySelector('[data-fw-default-cost-note]');if(note)note.textContent='RFID e etiqueta padrão aplicados. O insumo agrupado da planilha não foi somado novamente.';}form.elements.namedItem('label_cost_per_piece').value=RECIPE_UNIT_DEFAULTS.label;form.elements.namedItem('rfid_cost_per_piece').value=RECIPE_UNIT_DEFAULTS.rfid;return;}

 const applyCost=e.target.closest('[data-fw-apply-cost]');if(applyCost){const cost=state.costReferences.find(c=>c.id===applyCost.dataset.fwApplyCost);if(cost)applyRecipeCost(applyCost.closest('form'),cost);return;}

 if(e.target.closest('[data-fw-modal-close]')){closeRecipeDialog();return;}
 const editRecipe=e.target.closest('[data-fw-edit-recipe]');if(editRecipe){openRecipeDialog(null,editRecipe.dataset.fwEditRecipe,editRecipe);return;}
 const linkButton=e.target.closest('[data-fw-link-recipe]');if(linkButton){openRecipeDialog(linkButton.dataset.fwLinkRecipe,null,linkButton);return;}

 const resetDemand=e.target.closest('[data-fw-demand-reset]');if(resetDemand){const row=resetDemand.closest('tr'),input=row.querySelector('[data-fw-demand-quantity]');input.value=input.dataset.suggestion;demandDrafts.delete(resetDemand.dataset.fwDemandReset);row.querySelector('[data-fw-demand-meters]').textContent=input.dataset.hasRecipe==='true'?br(Number(input.value)*n(input.dataset.consumption),2)+' m':'Não calculado';input.setCustomValidity('');resetDemand.hidden=true;input.focus();return;}

 const catalog=e.target.closest('[data-fw-catalog-action]');if(catalog){
  const {fwCatalogAction:action,id}=catalog.dataset;
  if(action==='edit'){const row=catalog.closest('[data-fw-catalog-row]'),details=row.querySelector('details');details.open=true;details.querySelector('[name=name]').focus();return;}
  if(action==='copy'){fillCatalogModel(id);return;}
  if(action==='delete'&&!window.confirm('Excluir este cadastro sem vínculos? Esta ação não poderá ser desfeita.'))return;
  await run(()=>catalogAction(action,id));return;
 }

 const lotQuality=e.target.closest('[data-fw-open-lot-quality]');if(lotQuality){const lot=state.lots.find(l=>l.id===lotQuality.dataset.fwOpenLotQuality);if(lot){changeWorkflowScreen('quality',lot.id,String(lot.invoice_number||'').trim()||'Sem NF • '+(lot.lot_code||lot.id));}return;}
 if(e.target.closest('[data-fw-quality-all]')){state.qualityLot=null;render();return;}
 if(e.target.closest('[data-fw-back]')){returnToScreen();return;}
 const tab=e.target.closest('[data-fw-tab]');if(tab){changeWorkflowScreen(tab.dataset.fwTab);return}
 const xmlLine=e.target.closest('[data-fw-invoice-line]');if(xmlLine){const r=state.invoiceLines?.[Number(xmlLine.dataset.fwInvoiceLine)],form=(xmlLine.closest('dialog')||document).querySelector('[data-fw-form=receipt]');if(r&&form)for(const [key,value] of Object.entries(r)){const input=form.elements.namedItem(key);if(input)input.value=value??'';}return;}
 const invoiceTab=e.target.closest('[data-fw-quality-invoice]');if(invoiceTab){state.qualityInvoice=invoiceTab.dataset.fwQualityInvoice;render();return}
 if(e.target.closest('[data-fw-open]')){setFlowMode(true);render();return}
 const dimension=e.target.closest('[data-dimension-view]');if(dimension){if(!restoringScreen&&(state.mode||dimensionScreen!==dimension.dataset.dimensionView))rememberScreen();dimensionScreen=dimension.dataset.dimensionView;setFlowMode(false);document.querySelectorAll('.gao-textile-subnav .active').forEach(b=>b.classList.remove('active'));dimension.classList.add('active')}
 if(e.target.closest('[data-fw-buy-map]')){document.querySelector('.gao-textile-subnav [data-dimension-view=map]')?.click();return;}
 if(e.target.closest('[data-fw-refresh]')){if(state.refreshing||state.busy)return;state.refreshing=true;state.error='';try{await window.GAO_REFRESH_LINEN_SNAPSHOT?.();await (state.org?reload():init());}catch(err){state.loaded=false;state.error=err.message;}finally{state.refreshing=false;render();}return}
 if(e.target.closest('[data-fw-create-order]')){await run(createOrder);return}
 if(e.target.closest('[data-fw-add-po-line]')){const form=e.target.closest('form');form.querySelector('[data-fw-po-lines]')?.insertAdjacentHTML('beforeend',poLineHtml());refreshPurchaseReferences(form);return}
 const removePoLine=e.target.closest('[data-fw-remove-po-line]');if(removePoLine){if(removePoLine.closest('form').querySelectorAll('[data-fw-po-line]').length>1)removePoLine.closest('[data-fw-po-line]').remove();return}
 const receivePo=e.target.closest('[data-fw-receive-po-item]');if(receivePo){receivePurchaseItem(receivePo.dataset.fwReceivePoItem,receivePo);return}
 const report=e.target.closest('[data-fw-report]');if(report){await run(()=>openQualityReport(report.dataset.fwReport));return}
 const shipBtn=e.target.closest('[data-fw-ship]');if(shipBtn){await run(()=>ship(shipBtn.dataset.fwShip));return}
 const ret=e.target.closest('[data-fw-return]');if(ret){await run(()=>returnForm(ret.dataset.fwReturn));return}
});
document.addEventListener('change',async e=>{
 const receipt=e.target.closest('[data-fw-form="receipt"]');if(receipt&&e.target.name==='fabric_id'){const ref=state.fabric.find(f=>f.id===e.target.value);if(ref?.supplier_id)receipt.querySelector('[name="supplier_id"]').value=ref.supplier_id;}else if(receipt&&e.target.name==='supplier_id'){const select=receipt.querySelector('[name="fabric_id"]');select.innerHTML='<option value="">Referência comercial da NF</option>'+receiptReferenceOptions(e.target.value,select.value);}
 const purchase=e.target.closest('[data-fw-form="purchaseOrder"]');if(purchase&&(e.target.name==='supplier_id'||e.target.matches('[data-fw-purchase-standard]')||e.target.name==='fabric_id')){refreshPurchaseReferences(purchase);return;}

 if(e.target.matches('[data-fw-source-all]')){refreshRecipeSources(e.target.closest('form'));return;}

 if(e.target.matches('[data-fw-material-link]')){fillMaterialLink(e.target.value);return;}

 if(e.target.matches('[data-fw-catalog-model]')){fillCatalogModel(e.target.value);return;}
 const catalogForm=e.target.closest('[data-fw-form="fabric"]');if(catalogForm&&e.target.name==='code'){
  const candidates=state.fabric.filter(f=>f.active!==false&&f.code.trim().toUpperCase()===e.target.value.trim().toUpperCase());
  for(const key of ['name','fabric_type','composition','width_m']){const values=[...new Set(candidates.map(f=>String(f[key]??'')))];const input=catalogForm.elements.namedItem(key);if(!input.value&&values.length===1)input.value=values[0];}
 }
 if(e.target.matches('[data-fw-invoice-xml]')){try{await readInvoiceXML(e.target.files?.[0],e.target.closest('dialog')||document)}catch(err){state.error=err.message;render()}return;}

 const form=e.target.closest('form[data-fw-form="recipe"]');if(!form)return;
 const costPicker=e.target.closest('[data-fw-cost-source]');
 if(costPicker){
  const row=state.costReferences.find(r=>r.id===costPicker.value);if(!row)return;
  if(!form.querySelector('[name=consumption_m_per_piece]').value)form.querySelector('[name=consumption_m_per_piece]').value=row.consumption_m_per_piece??'';
  applyRecipeCost(form,row);
  if(!form.querySelector('[name=product_name]').value)form.querySelector('[name=product_name]').value=row.product_name||'';
  if(!form.querySelector('[name=product_reference]').value){
   const match=(window.GAO_LINEN_NEED_SNAPSHOT||[]).find(x=>String(x.produtoNome||'').trim().toLocaleUpperCase('pt-BR')===String(row.product_name||'').trim().toLocaleUpperCase('pt-BR'));
   if(match?.produtoId)form.querySelector('[name=product_reference]').value=String(match.produtoId);
  }
  form.querySelector('[data-fw-cost-note]').textContent='Controle de Tecido • Custo de Produção • '+fabricCostReferenceLabel(row)+' • consumo '+br(row.consumption_m_per_piece,3)+' m/peça • tecido R$ '+br(row.fabric_cost_per_piece)+' ('+br(row.fabric_price_per_m,2)+' R$/m) • facção R$ '+br(row.faction_cost_per_piece)+' • etiqueta R$ '+br(row.label_cost_per_piece)+' • RFID R$ '+br(row.rfid_cost_per_piece)+' • demais insumos R$ '+br(row.extras_cost_per_piece)+' • total R$ '+br(row.total_cost_per_piece)+'/peça.';
  }
  const consumptionPicker=e.target.closest('[data-fw-consumption-source]');
  if(consumptionPicker&&consumptionPicker.value){
   const row=latestFabricConsumptionByVariant(state.consumptionReferences).find(r=>r.variant_key===consumptionPicker.value);if(!row)return;
   form.querySelector('[name=consumption_m_per_piece]').value=Number(row.consumption_m_per_piece).toFixed(4).replace(/0+$/,'').replace(/\.$/,'');
   if(!form.querySelector('[name=product_name]').value)form.querySelector('[name=product_name]').value=row.product_name||'';
   const match=(window.GAO_LINEN_NEED_SNAPSHOT||[]).find(x=>String(x.produtoNome||'').trim().toLocaleUpperCase('pt-BR')===String(row.product_name||'').trim().toLocaleUpperCase('pt-BR'));
   if(!form.querySelector('[name=product_reference]').value&&(match?.produtoId||row.product_code))form.querySelector('[name=product_reference]').value=String(match?.produtoId||row.product_code);
   const history=row.source_history||[];
   form.querySelector('[data-fw-consumption-note]').textContent='Controle de Tecido • Pedido Produção • linha '+row.source_row+' • '+(row.source_date||'data sem registro')+' • tamanho '+(row.size||'não informado')+' • '+(row.fabric_description||'tecido não informado')+' • cor '+(row.color_description||'não informada')+(history.length>1?' • histórico: '+history.map(x=>br(x.consumption_m_per_piece,4)+' m em '+(x.source_date||'sem data')).join(' → '):'');
  }
});
document.addEventListener('change',event=>{
 const input=event.target;
 if(!input.matches('[data-fw-select-all-po],[data-fw-select-po]'))return;
 const dialog=input.closest('[data-fw-po-dialog="supplier"]');
 if(!dialog)return;
 if(input.hasAttribute('data-fw-select-all-po')){
  for(const order of dialog.querySelectorAll('[data-fw-select-po]'))order.checked=input.checked;
 }
 updateSupplierSelection(dialog);
});
document.addEventListener('change',e=>{if(e.target.matches('[data-fw-budget-month]')&&e.target.value){state.budgetMonth=e.target.value;render();document.querySelector('[data-fw-budget-month]')?.focus();}});
document.addEventListener('submit',async e=>{const form=e.target.closest('[data-fw-form]');if(!form)return;e.preventDefault();if(form.dataset.fwForm==='factionInvoice'){await saveFactionInvoice(form);return;}const standardDialog=form.closest('[data-fw-standard-dialog]');if(standardDialog){if(standardDialog.dataset.saving==='true')return;standardDialog.dataset.saving='true';const buttons=[...standardDialog.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);try{await submit(form);await reload();render();const supplierId=standardDialog.dataset.fwSupplierEditor;standardDialog.close();standardDialog.remove();if(supplierId){for(const list of document.querySelectorAll('[data-fw-buy-dialog] [data-fw-supplier-list]'))list.outerHTML=supplierListView();openStandardWindow('supplier',supplierId);}}catch(err){const box=standardDialog.querySelector('[data-fw-standard-error]');box.textContent=err.message||String(err);box.hidden=false;}finally{standardDialog.dataset.saving='false';buttons.forEach(b=>b.disabled=false);}return;}if(form.closest('[data-fw-recipe-dialog]')){await saveRecipeDialog(form);return;}await run(async()=>{if(form.dataset.fwForm==='qualityBatch')await saveQualityBatch(form);else await submit(form);form.reset();await reload()})});
async function syncOrderStatuses(){for(const o of state.orders.filter(x=>['ABERTA','PARCIAL','ENVIADA'].includes(x.status))){const items=state.items.filter(i=>i.order_id===o.id);if(!items.length)continue;const done=items.every(i=>orderStats(i).accepted+orderStats(i).rejected>=n(i.ordered_pieces));const any=items.some(i=>orderStats(i).accepted+orderStats(i).rejected>0);const sent=items.some(i=>orderStats(i).issued>0);const status=done?'CONCLUIDA':any?'PARCIAL':sent?'ENVIADA':'ABERTA';if(status!==o.status){const updated_at=new Date().toISOString();await api('/rest/v1/fabric_production_orders?id=eq.'+o.id,{method:'PATCH',body:JSON.stringify({status,updated_at})});Object.assign(o,{status,updated_at});}}}
async function run(fn){if(state.busy)return;state.busy=true;state.error='';render();try{await fn();await reload();await syncOrderStatuses()}catch(err){state.error=err.message||String(err)}finally{state.busy=false;render();window.dispatchEvent(new Event('gao-production-updated'))}}
function mount(){
 const path=location.pathname.replace(/\/+$/,'');const route=path==='/enxoval-tecidos'||location.hash==='#enxoval'||location.hash==='#enxoval-tecidos'||directFactionRoute;if(!route){document.querySelector('#gao-fabric-flow')?.remove();return}
 const shell=document.querySelector('#gao-linen-risk-shell');if(!shell)return;if(shell.classList.contains('fw-mode')!==state.mode)shell.classList.toggle('fw-mode',state.mode);
 const nav=document.querySelector('.gao-textile-subnav');
 if(!nav)return;

 if(state.mode)nav.querySelectorAll('[data-dimension-view].active').forEach(b=>b.classList.remove('active'));
 nav.querySelectorAll('[data-fw-tab]').forEach(b=>{const active=state.mode&&b.dataset.fwTab===state.tab;if(b.classList.contains('active')!==active)b.classList.toggle('active',active)});
 const flowButton=nav.querySelector('[data-fw-open]');flowButton?.classList.toggle('active',state.mode);flowButton?.setAttribute('aria-pressed',String(state.mode));
 if(!shell.querySelector('#gao-fabric-flow')){const host=document.createElement('div');host.id='gao-fabric-flow';host.hidden=!state.mode;shell.appendChild(host);render();if(!state.org){init().then(render).catch(err=>{state.error=err.message;render()})}}
}
const buying=createBuyingController({state,buyingSnapshot,esc,n,br,rpc,reload,render,uid,fabricBuyingBalances,liveBalances,fabricMatches,openRecipeDialog,productionView,trackingView,ordersTable,purchaseOrderView,openPurchaseOrder,stockPanels,qualityView,costView,forecastProductMatrix,standardsManagementView,recipeView,openFabricPurchaseDraft,submit,saveQualityBatch,returnForm,orderStats,syncOrderStatuses,refreshPurchaseReferences});
const inventoryStyle=document.createElement('style');
inventoryStyle.textContent=`
.fw-recipe-dialog.fw-inventory-dialog[open]{display:flex;flex-direction:column;box-sizing:border-box;width:min(860px,calc(100% - 20px));max-height:calc(100dvh - 24px);overflow:hidden}
.fw-inventory-dialog > .fw-modal-head{flex:none}
.fw-inventory-dialog > .fw-panel{display:flex;flex-direction:column;min-height:0;overflow:hidden;box-sizing:border-box}
.fw-inventory-dialog .fw-panel > form[data-faction-form="factionInventory"]{display:flex;flex-flow:column nowrap;align-items:stretch;gap:12px;min-width:0;min-height:0;margin:0}
.fw-inventory-meta{display:grid;grid-template-columns:minmax(130px,180px) minmax(0,1fr);gap:12px}
.fw-inventory-dialog .fw-panel form .fw-inventory-meta label{display:grid;gap:5px;min-width:0}
.fw-inventory-dialog input:not([type=hidden]){box-sizing:border-box;width:100%;min-width:0}
.fw-inventory-help{margin:0;color:#39566e}
.fw-inventory-meta,.fw-inventory-help,.fw-inventory-actions{flex:none}
.fw-inventory-table{overflow:auto;min-height:0;border:1px solid #d7e4ef;border-radius:8px}
.fw-inventory-dialog .fw-inventory-table table{width:100%;min-width:0;table-layout:fixed;border-collapse:collapse}
.fw-inventory-table thead th{position:sticky;top:0;background:#eef6fc;z-index:1}
.fw-inventory-table th,.fw-inventory-table td{padding:8px 10px;text-align:left;overflow-wrap:anywhere}
.fw-inventory-table thead th:first-child{width:50%}
.fw-inventory-table tbody th{font-weight:400}
.fw-inventory-table small{display:block;color:#415f76}
.fw-inventory-new{display:grid;gap:6px}
.fw-inventory-actions{display:flex;justify-content:space-between;gap:8px;padding-top:4px}
.fw-inventory-actions [data-inventory-add]{background:#edf5fb;color:#164d78;border:1px solid #b9d6ec}
@media(max-width:520px){
 .fw-inventory-table th,.fw-inventory-table td{padding:6px 5px}
 .fw-inventory-table thead th:first-child{width:40%}
 .fw-inventory-meta{grid-template-columns:1fr;gap:6px}
}
`;
document.head.appendChild(inventoryStyle);
function factionInventoryLine(row={},existing=false){
 const field=(key,type,label,attrs='')=>'<input data-field="'+key+'" type="'+type+
  '" value="'+esc(row[key]??'')+'" aria-label="'+esc(label)+'" '+attrs+'>';
 const meta=[row.supplier_or_brand,row.width_m==null?'':br(row.width_m,3)+' m de largura'].filter(Boolean).join(' · ');
 const identity=existing?
  '<strong>'+esc(row.material)+'</strong>'+(meta?'<small>'+esc(meta)+'</small>':'')+
  field('material','hidden','Tecido')+field('supplier_or_brand','hidden','Fornecedor')+field('width_m','hidden','Largura'):
  '<div class="fw-inventory-new">'+field('material','text','Tecido','placeholder="Nome do tecido" required maxlength="120"')+
  field('supplier_or_brand','text','Fornecedor ou marca','placeholder="Fornecedor ou marca" maxlength="120"')+
  field('width_m','number','Largura em metros','placeholder="Largura (m)" min=".001" max="99999.999" step=".001"')+
  '<button type="button" data-inventory-remove>Remover linha</button></div>';
 const previous=existing?(row.physical_m==null?'Pendente':br(row.physical_m,3)):'—';
 return '<tr data-inventory-line><th scope="row">'+identity+'</th><td>'+previous+'</td><td>'+
  field('physical_m','number','Nova contagem em metros'+(existing?' de '+row.material+(row.supplier_or_brand?' · '+row.supplier_or_brand:''):''),
   'min="0" max="99999999999.999" step=".001" inputmode="decimal"'+
   (existing&&row.physical_m==null?' placeholder="Pendente"':' required'))+'</td></tr>';
}
function factionInventoryForm(){
 const latest=state.factionInventories?.[0];
 const rows=latest?.lines||(state.factionStock?.counts||currentFactionCount());
 const today=localDay(new Date().toISOString());
 return '<form data-faction-form="factionInventory">'+
  '<input type="hidden" name="id" value="'+esc(uid())+'"><input type="hidden" name="previous" value="'+esc(latest?.id||'')+'">'+
  '<div class="fw-inventory-meta"><label>Data da contagem<input type="date" name="counted_on" required value="'+today+'"'+
   (latest?' min="'+esc(latest.counted_on)+'"':'')+' max="'+today+'"></label>'+
  '<label>Observação (opcional)<input name="notes" maxlength="1000"></label></div>'+
  '<p class="fw-inventory-help">Confira a nova contagem em metros. Se o tecido acabou, informe 0.</p>'+
  '<div class="fw-inventory-table"><table><thead><tr><th scope="col">Tecido</th><th scope="col">Saldo anterior (m)</th><th scope="col">Nova contagem (m)</th></tr></thead>'+
  '<tbody data-inventory-lines>'+(rows.length?rows.map(row=>factionInventoryLine(row,true)).join(''):factionInventoryLine())+'</tbody></table></div>'+
  '<template data-inventory-template>'+factionInventoryLine()+'</template>'+
  '<footer class="fw-inventory-actions"><button type="button" data-inventory-add>+ Adicionar tecido</button>'+
  '<button type="submit">Salvar inventário</button></footer></form>';
}
function factionInventoryHistory(){
 const records=state.factionInventories||[];
 const meters=value=>value==null?'Pendente':br(value,3)+' m';
 const timestamp=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
 return '<section class="fw-panel"><h3>Histórico de inventários</h3>'+
  (state.factionInventoryError?'<p role="alert">Histórico indisponível. Atualize os dados.</p>':'')+
  records.map(record=>{
   const rows=record.lines.flatMap((row,index)=>{
    const prior=record.previous_lines[index];
    if(prior&&prior.physical_m===row.physical_m)return [];
    return ['<tr><td>'+esc([row.material,row.supplier_or_brand].filter(Boolean).join(' · '))+'</td><td>'+
     (prior?meters(prior.physical_m):'Nova linha')+'</td><td>'+meters(row.physical_m)+'</td></tr>'];
   }).join('');
   return '<details data-fw-detail-key="faction-inventory-'+esc(record.id)+'"><summary>Contagem de '+purchaseDate(record.counted_on)+
    ' · '+esc(record.recorded_by_name)+' · '+esc(timestamp.format(new Date(record.recorded_at)))+'</summary>'+
    (record.notes?'<p>'+esc(record.notes)+'</p>':'')+
    (rows?purchaseTable(['Tecido','Antes','Depois'],rows):'<p>Nenhuma alteração de metragem.</p>')+'</details>';
  }).join('')+(!records.length&&!state.factionInventoryError?'<p>Nenhum inventário lançado pelo portal.</p>':'')+'</section>';
}
function factionOpeningInventory(){
 const opening=state.factionOpeningLots||[];
 return opening.length?state.factionInventories?.find(inventory=>inventory.id===opening[0].inventory_id):state.factionInventories?.[0];
}
function factionOpeningView(){
 const inventory=factionOpeningInventory();
 if(!inventory||!state.canOperateFaction||!(state.canManagePurchases||state.canReserveFaction))return '';
 const opening=state.factionOpeningLots||[];
 const rows=inventory.lines.map((line,index)=>{
  if(!(n(line.physical_m)>0))return '';
  const linked=opening.find(row=>row.inventory_id===inventory.id&&row.line_index===index);
  const name=internalName(state.fabric.find(f=>f.id===linked?.fabric_id));
  return '<tr><td>'+esc(line.material)+'</td><td>'+esc(line.supplier_or_brand||'—')+'</td><td>'+br(line.physical_m,3)+' m</td><td>'+
   (linked?esc(name):'<button type="button" data-faction-action="open-inventory" data-faction-id="'+index+'">Vincular e liberar saldo</button>')+'</td></tr>';
 }).join('');
 return '<section class="fw-panel"><h3>Saldo de abertura do inventário · '+esc(purchaseDate(inventory.counted_on))+'</h3>'+
  '<p>Vincule cada linha a um tecido homologado para disponibilizar a metragem contada. Os recebimentos posteriores e os movimentos de corte compõem o saldo atual.</p>'+
  '<div class="fw-table-scroll"><table><thead><tr><th>Tecido contado</th><th>Fornecedor ou marca</th><th>Saldo de abertura</th><th>Vínculo</th></tr></thead><tbody>'+rows+'</tbody></table></div></section>';
}
function factionInvoiceEntry(){
 const rows=state.invoiceCatalog;
 const notice=state.invoiceNotice?'<p role="status">'+esc(state.invoiceNotice)+'</p>':'';
 if(!rows)return '<div class="fw-panel"><p role="status">'+esc(state.invoiceCatalogError||'Carregando tecidos homologados…')+'</p>'+
  (state.invoiceCatalogError?'<button type="button" data-fw-tab="receipt">Tentar novamente</button>':'')+'</div>';
 if(!rows.length)return '<div class="fw-panel"><p>Nenhum tecido homologado com fornecedor cadastrado.</p></div>';
 return '<div class="fw-panel"><h3>Entrada de tecido por nota fiscal</h3>'+notice+
  '<p>O lote fica pendente de inspeção da Qualidade.</p><form data-fw-form="factionInvoice">'+
  '<label class="fw-field">Tecido homologado<select name="fabric" required><option value="">Selecione</option>'+
  rows.map(r=>'<option value="'+esc(r.id)+'">'+esc(r.code+' · '+r.name+' · '+r.supplier)+'</option>').join('')+'</select></label>'+
  '<label class="fw-field">Número da NF<input name="invoice" maxlength="80" required></label>'+
  '<label class="fw-field">Lote<input name="lot" maxlength="120" required></label>'+
  '<label class="fw-field">Quantidade recebida (m)<input type="number" name="meters" min="0.001" step="0.001" required></label>'+
  '<label class="fw-field">Preço do tecido (R$/m)<input type="number" name="price" min="0" step="0.0001" required></label>'+
  '<label class="fw-field">Data do recebimento<input type="date" name="received" required></label>'+
  '<p data-fw-invoice-error role="alert"></p><button type="submit">Registrar entrada</button></form></div>';
}

async function saveFactionInvoice(form){
 if(!state.canEnterInvoice||form.dataset.saving==='true')return;
 const data=Object.fromEntries(new FormData(form));
 const button=form.querySelector('button[type="submit"]'),error=form.querySelector('[data-fw-invoice-error]');
 form.dataset.saving='true';button.disabled=true;error.textContent='';
 try{
  const created=await rpc('faction_intake_invoice',{p_org:state.org,p_fabric:data.fabric,p_invoice:data.invoice,
   p_lot:data.lot,p_meters:data.meters,p_price:data.price,p_received:data.received});
  state.invoiceNotice=created?'Recebimento registrado. Lote pendente de inspeção.':'Esta nota e lote já foram registrados.';
  if(state.tab==='receipt')render();
 }catch(err){error.textContent=err.message||'Não foi possível registrar a entrada.';}
 finally{form.dataset.saving='false';button.disabled=false;}
}

function factionAvailableStock(){
 if(!state.loaded)return '<p role="status">Carregando estoque de tecidos…</p>';
 if(state.factionStockError||(!state.factionStock&&state.factionCountsError))
  return '<p role="alert">Estoque indisponível. Clique em Atualizar dados para tentar novamente.</p>';
 const lots=(!state.canReserveFaction&&state.factionStock?.lots)||liveBalances('cut').filter(lot=>lot.quality_status==='APROVADO'&&lot.onhand>0)
  .map(lot=>({...lot,fabric_label:internalName(state.fabric.find(fabric=>fabric.id===lot.fabric_id))}));
 const rows=lots.map(lot=>'<tr><td>'+esc(lot.fabric_label)+'</td><td>'+esc(lot.lot_code)+'</td><td>'+br(lot.onhand,3)+
  ' m</td><td>'+br(lot.reserved,3)+' m</td><td><strong>'+br(Math.max(0,n(lot.onhand)-n(lot.reserved)),3)+' m</strong></td><td>'+lotActions(lot.id)+'</td></tr>').join('');
 const lotsView='<section class="fw-panel"><h3>Lotes liberados para reserva</h3><p>Disponível é o saldo do lote após descontar as reservas. A posição física informada aparece separadamente abaixo.</p>'+
  '<div class="fw-table-scroll"><table><thead><tr><th>Tecido</th><th>Lote</th><th>Saldo do lote</th><th>Reservado</th><th>Disponível</th><th>Ação</th></tr></thead><tbody>'+
  (rows||'<tr><td colspan="6">Nenhum lote liberado com saldo.</td></tr>')+'</tbody></table></div></section>';
 const latest=state.factionInventories?.[0];
 const current=latest?factionStockPosition(latest.lines.map(row=>({...row,source_key:latest.id,reported_on:latest.counted_on})),false,true):
  state.factionStock?factionStockPosition(state.factionStock.counts,false):factionStockPosition();
 return (state.canOperateFaction&&!state.factionInventoryError?'<div class="fw-tabs"><button type="button" data-faction-action="inventory">Lançar inventário</button></div>':'')+
  (state.canManagePurchases||state.canEnterInvoice?'<div class="fw-tabs"><button type="button" data-fw-tab="receipt">Receber nota fiscal de tecido</button></div>':'')+
  current+factionOpeningView()+lotsView+factionInventoryHistory();
}
const factionWorkflow=createFactionWorkflow({state,esc,n,br,liveBalances:()=>liveBalances('cut'),historicalBalances:()=>liveBalances('confirm'),factionOpeningInventory,fabricMatches,internalName,physicalFactionMeters,orderStats,demandView,factionDesk,factionAvailableStock,factionInventoryForm,render,run,rpc,reload,reloadReservations:reloadFactionReservations,uid,supplierOptionList,openFabricPurchaseDraft,submit,returnForm,syncOrderStatuses});
function dispatchPrice(recipe){
 const lots=state.lots.filter(lot=>fabricMatches(lot.fabric_id,recipe.fabric_id));
 const meters=lots.reduce((sum,lot)=>sum+n(lot.quantity_received_m),0);
 return meters>0 ? lots.reduce((sum,lot)=>sum+n(lot.quantity_received_m)*n(lot.effective_price_per_m),0)/meters : 0;
}
bindGaoDispatch({
 state,rpc,reload,draw:render,editRecipe:openRecipeDialog,
 demand:()=>window.GAO_FACTION_MAP_DEMAND,
 choices:map=>buildMapDispatchChoices(map,state,dispatchPrice,forecastIncluded)
});
new MutationObserver(mount).observe(document.documentElement,{childList:true,subtree:true});
setInterval(mount,900);
})();
