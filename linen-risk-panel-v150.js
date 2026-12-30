import { isClientReport, normalizeClientReport, dimensionByClient } from './linen-client-dimension-v1.mjs?v=6';
import { aggregatePurchaseRow, consolidatedPurchase, purchaseCsv, purchaseResults, purchaseSummary, scenarioNames, filteredPurchaseRows, purchaseCategories } from './linen-consolidated-purchase-v1.mjs?v=7';
import {mapToolsMarkup,bindMapTools,idealBulkPayload,saveIdealBulk} from './linen-map-tools-v1.mjs?v=1';
import {normalizeImportedLinenRows,formatLinenCsvValue} from './linen-number-v1.mjs?v=3';
import { prepareWeeklyStock } from './linen-weekly-stock-v1.mjs?v=4';
import { applyFactionToRows, buildFactionMap, buildPendingProductionCoverage, applyPendingProductionCoverage, factionQuantityFor, listMovementItems, parseDelimitedRows, summarizeDimensioning, summarizeRows, applyIdealReferences, idealReferenceKey } from './linen-risk-rules-v150.mjs?v=234';

const DATA = '/assets/linen-rfid-report-2026-10-13.json';
const FACTION_DATA = '/assets/linen-production-pending-2026-10-13.json';

const HISTORY_KEY = 'gao-linen-history-v1';
const SUPABASE_URL = 'https://aotvwmuddqkqrvadngsn.supabase.co';
const SUPABASE_KEY = 'sb_publishable_ItinV-uY40ibPEegIcfotw_laEMvH-F';
const LINEN_SNAPSHOT_TABLE = 'linen_rfid_snapshots';
const CURRENT_KEY = 'gao-linen-current-v1';
const route = () => {
  const path = location.pathname.replace(/\/+$/, '');
  return path === '/enxoval-tecidos' || location.hash === '#enxoval' || location.hash === '#enxoval-tecidos' || path === '/enxoval-tecidos/faccao';
};
const br = (v, d = 0) => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: d, minimumFractionDigits: d });
const dateBr = value => {
  if (!value) return '';
  const parts = String(value).slice(0, 10).split('-');
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : String(value);
};
const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
let state = {
  loaded: false,
  error: '',
  baseRows: [],
  rows: [],
  asOf: '',
  informedAt: '',
  sourceSheet: '',
  sourceRule: '',
  fileName: 'relatorio-geral enxoval 21.xlsx',
  uploadMessage: '',
  dimensionView: location.hash === '#movimentacoes-enxoval' ? 'movements' : 'map',
  movementListOpen: true,
  movementDirection: 'supply',
  openFilter: '',
  factionMap: {},
  trackingMap: {},
  serviceOrderMap: {},
  factionSource: '',
  coverageReady: false,
  productionError: '',
  cloudReady: false,
  cloudCanWrite: false,
  cloudOrgId: '',
  cloudStatus: '',
  cloudUpdatedAt: '',
  needsCloudSync: false,
  cloudBusy: false
};

let rfidRevision = 0;
let decisionPreferences = null;
let decisionPreferencesError = false;
let decisionPreferencesLoad;
let decisionPreferencesRevision = 0;

async function refreshDecisionPreferences() {
  if (decisionPreferencesLoad) return decisionPreferencesLoad;
  const revision = decisionPreferencesRevision;
  decisionPreferencesLoad = (async () => {
    try {
      const context = await cloudContext();
      const references = new Set();
      const pageSize = 500;
      for (let offset = 0; ; offset += pageSize) {
        const query = new URLSearchParams({
          select: 'product_reference',
          organization_id: 'eq.' + context.organizationId,
          include_in_forecast: 'eq.false',
          order: 'product_reference.asc',
          limit: pageSize,
          offset
        });
        const response = await fetch(SUPABASE_URL + '/rest/v1/fabric_faction_forecast_preferences?' + query, {
          headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + context.token },
          cache: 'no-store',
          signal: AbortSignal.timeout(12000)
        });
        if (!response.ok) throw Error('Matriz de produtos indisponível.');
        const page = await response.json();
        for (const row of page) references.add(row.product_reference);
        if (page.length < pageSize) break;
      }
      if (revision !== decisionPreferencesRevision) return;
      decisionPreferences = { organizationId: context.organizationId, references };
      decisionPreferencesError = false;
    } catch {
      if (revision === decisionPreferencesRevision) decisionPreferencesError = true;
    }
  })();
  try {
    await decisionPreferencesLoad;
  } finally {
    decisionPreferencesLoad = undefined;
  }
}

window.addEventListener('gao-fabric-forecast-setting-saved', event => {
  const { organizationId, reference, include } = event.detail;
  decisionPreferencesRevision++;
  if (!decisionPreferences || decisionPreferences.organizationId !== organizationId) {
    if (route()) void Promise.resolve(decisionPreferencesLoad).then(() => refreshDecisionPreferences()).then(render);
    return;
  }
  if (include) decisionPreferences.references.delete(reference);
  else decisionPreferences.references.add(reference);
  if (route()) render();
});

window.addEventListener('focus', () => {
  if (route() && state.loaded && state.dimensionView === 'map') void refreshDecisionPreferences().then(render);
});

function readHistory() { try { const raw = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); const seen = new Set(); return raw.filter(item => { const key = `${item.asOf}|${item.label}|${item.estoque}|${item.pedidoReal}|${item.faccao}`; if (seen.has(key)) return false; seen.add(key); return true; }); } catch { return []; } }
function readCurrent() { try { return JSON.parse(localStorage.getItem(CURRENT_KEY) || 'null'); } catch { return null; } }
function saveCurrent() { try { localStorage.setItem(CURRENT_KEY, JSON.stringify({ baseRows: state.baseRows, factionMap: state.factionMap, rows: state.rows, asOf: state.asOf, informedAt: state.informedAt, sourceSheet: state.sourceSheet, sourceRule: state.sourceRule, fileName: state.fileName, factionSource: state.factionSource, cloudUpdatedAt: state.cloudUpdatedAt, needsCloudSync: state.needsCloudSync })); } catch {} }
function snapshot(label = state.fileName) {
  const s = summary(); const t = sourceTotals();
  return { id: `${Date.now()}`, label, asOf: state.asOf || new Date().toISOString().slice(0, 10), informedAt: state.informedAt || state.asOf, source: state.factionSource || '', total: s.total, red: s.red, yellow: s.yellow, pedido: s.pedido, pedidoReal: s.pedidoReal, faccao: s.faccao, estoque: t.total, supply: listMovementItems(state.rows).filter(x=>x.direcao==='supply').reduce((a,x)=>a+x.quantidade,0), returns: listMovementItems(state.rows).filter(x=>x.direcao==='return').reduce((a,x)=>a+x.quantidade,0) };
}
function saveHistory() { try { const item = snapshot(); const old = readHistory(); localStorage.setItem(HISTORY_KEY, JSON.stringify([item, ...old].slice(0, 24))); } catch {} }
function resetCurrentBase() { localStorage.removeItem(CURRENT_KEY); location.reload(); }
const IDEALS_TABLE = 'linen_ideal_references';
let idealReferences = new Map();
let idealRevision = 0;
let idealSaving = false;
let idealMessage = '';

function rowsWithIdeal(rows = state.baseRows) {
  return applyIdealReferences(rows, idealReferences);
}

function recalculateIdealDecisions() {
  const base = rowsWithIdeal();
  state.rows = state.coverageReady
    ? applyPendingProductionCoverage(base, state)
    : applyFactionToRows(base, state.factionMap);
}

async function readIdealReferences(context) {
  const all = new Map(), limit = 500;
  for (let offset = 0; ; offset += limit) {
    const query = new URLSearchParams({select:'product_key,ideal',organization_id:'eq.'+context.organizationId,order:'product_key',limit,offset});
    const response = await fetch(SUPABASE_URL + '/rest/v1/' + IDEALS_TABLE + '?' + query, {
      headers: {apikey:SUPABASE_KEY, Authorization:'Bearer '+context.token}, cache:'no-store'
    });
    if (!response.ok) throw Error('Não foi possível carregar as trocas ideais salvas.');
    const page = await response.json();
    for (const row of page) all.set(row.product_key, Number(row.ideal));
    if (page.length < limit) return all;
  }
}

async function refreshIdealReferences() {
  if (!route() || !state.loaded || idealSaving) return;
  const revision = idealRevision;
  try {
    const references = await readIdealReferences(await cloudContext());
    if (idealRevision !== revision || idealSaving) return;
    if (references.size === idealReferences.size && [...references].every(([key,value]) => idealReferences.get(key) === value)) return;
    idealReferences = references;
    recalculateIdealDecisions();
    render();
  } catch (error) {
    idealMessage = error.message;
    render();
  }
}
window.addEventListener('focus', refreshIdealReferences);

async function editIdealReference(event) {
  const input = event.currentTarget;
  const {produtoId, produtoNome, previousValue} = input.dataset;
  const productKey = idealReferenceKey({produtoId, produtoNome});
  const value = Number(String(input.value || '').replace(',', '.'));
  if (!productKey || !input.validity.valid || !Number.isFinite(value) || value < 0.1 || value > 99 || idealSaving) {
    input.value = previousValue || '';
    return;
  }
  if (idealReferences.get(productKey) === value) return;
  idealSaving = true;
  idealRevision++;
  input.disabled = true;
  try {
    const context = await cloudContext();
    const response = await fetch(SUPABASE_URL + '/rest/v1/' + IDEALS_TABLE + '?on_conflict=organization_id,product_key', {
      method: 'POST',
      headers: {apikey:SUPABASE_KEY, Authorization:'Bearer '+context.token, 'Content-Type':'application/json', Prefer:'resolution=merge-duplicates,return=minimal'},
      body: JSON.stringify({organization_id:context.organizationId,product_key:productKey,ideal:value})
    });
    if (!response.ok) throw Error(response.status === 401 || response.status === 403
      ? 'Seu perfil não pode salvar trocas ideais.'
      : 'Não foi possível salvar a troca ideal. Tente novamente.');
    idealReferences.set(productKey, value);
    recalculateIdealDecisions();
    idealMessage = `Meta de ${produtoNome} salva: ${br(value, 1)} trocas ideais.`;
  } catch (error) {
    input.value = previousValue;
    idealMessage = error.message;
  } finally {
    idealSaving = false;
    input.disabled = false;
    render();
  }
}
function deleteSelectedHistory() { const id = document.querySelector('#lr150-history-select')?.value; if (!id) return; const next = readHistory().filter(item => item.id !== id); localStorage.setItem(HISTORY_KEY, JSON.stringify(next)); render(); }
function deleteAllHistory() { localStorage.removeItem(HISTORY_KEY); render(); }

async function cloudContext() {
  const ready = window.GAO_AUTH_READY ? await window.GAO_AUTH_READY : null;
  const session = window.GAO_AUTH_SESSION || ready;
  const token = session?.access_token;
  const userId = session?.user?.id;
  if (!token || !userId) throw Error('Entre no Portal GAO para sincronizar a base.');
  const headers = { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + token };
  const params = new URLSearchParams({
    select: 'id,organization_id,role_name,organizations!inner(kind,active)',
    profile_id: 'eq.' + userId,
    active: 'eq.true'
  });
  const response = await fetch(SUPABASE_URL + '/rest/v1/memberships?' + params, { headers, cache: 'no-store' });
  const memberships = await response.json().catch(() => []);
  if (!response.ok) throw Error(memberships.message || 'Não foi possível validar seu acesso à GAO.');
  const member = (Array.isArray(memberships) ? memberships : []).find(item => item.organizations?.kind === 'gao' && item.organizations?.active);
  if (!member) throw Error('Seu usuário não tem vínculo ativo com a organização GAO.');
  const grants = await fetch(SUPABASE_URL + '/rest/v1/member_permissions?' + new URLSearchParams({
    select:'permission_code', membership_id:'eq.'+member.id, allowed:'eq.true'
  }), {headers, cache:'no-store'});
  if (!grants.ok) throw Error('Não foi possível consultar suas permissões de estoque.');
  const permissions = new Set((await grants.json()).map(row=>row.permission_code));
  const canWrite = permissions.has('textiles.inventory.manage') || permissions.has('textiles.production.manage');
  return { token, userId, organizationId: member.organization_id, canWrite };
}

let clientReport = null;
let clientNotice = '';
let purchaseFilter = 'all';
let purchaseScenario = 'position';
let clientSearch = '';
let clientSaving = false;
let clientAsOf = '';
let mapCategory='',mapIdealValue='',mapSelectionContext='';
const mapSelected=new Set();
const mapOptions=()=>({category:mapCategory,selected:mapSelected,value:mapIdealValue,busy:idealSaving,canEdit:state.cloudCanWrite});
const scopedMapRows=rows=>filteredPurchaseRows(rows,'all',clientSearch,mapCategory);

async function applyMapIdeals(rows,value){
  if(idealSaving||!mapSelected.size)return;
  const selected=new Set(mapSelected);
  mapIdealValue=value;
  idealSaving=true;idealRevision++;render();
  try{
    const context=await cloudContext();
    if(!context.canWrite)throw Error('Seu perfil não pode salvar metas de trocas.');
    const payload=idealBulkPayload(rows,selected,value,context.organizationId);
    const saved=await saveIdealBulk({payload,url:SUPABASE_URL,key:SUPABASE_KEY,token:context.token});
    for(const [key,ideal] of saved)idealReferences.set(key,ideal);
    recalculateIdealDecisions();
    idealMessage=`Meta de ${br(payload[0].ideal,1)} trocas salva para ${saved.size} ${saved.size===1?'peça':'peças'}. Necessidades recalculadas.`;
    mapSelected.clear();
  }catch(error){idealMessage=error.message;}
  finally{idealSaving=false;render();}
}

function legacyHasClientRows() {
  const ids = state.baseRows.map(row => String(row.produtoId || '').trim()).filter(Boolean);
  return /por[ _-]+cliente/i.test(state.fileName) || ids.length !== new Set(ids).size;
}

function currentClientReport() {
  return clientReport?.rows?.length && (!state.asOf || clientReport.as_of >= state.asOf)
    ? clientReport : null;
}

async function clientSnapshotRequest(context, method = 'GET', report = null) {
  const query = method === 'GET'
    ? new URLSearchParams({organization_id: 'eq.' + context.organizationId, select: 'rows,file_name,as_of'})
    : new URLSearchParams({on_conflict: 'organization_id'});
  const response = await fetch(SUPABASE_URL + '/rest/v1/linen_client_snapshots?' + query, {
    method,
    headers: {
      apikey: SUPABASE_KEY, Authorization: 'Bearer ' + context.token,
      'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=representation'
    },
    body: report ? JSON.stringify(report) : undefined,
    cache: 'no-store', signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw Error('Não foi possível acessar a base por cliente.');
  return (await response.json())[0] ?? null;
}

async function saveClientReport(rows, fileName) {
  if (clientSaving) return;
  clientSaving = true;
  clientNotice = 'Validando relatório por cliente…';
  render();
  try {
    const normalized = normalizeClientReport(rows);
    const date = clientAsOf || currentClientReport()?.as_of || todayLocal();
    if (date > todayLocal() || date < (clientReport?.as_of || '') || date < (state.asOf || '')) {
      throw Error('Informe uma data até hoje e igual ou posterior à última posição.');
    }
    const context = await cloudContext();
    if (!context.canWrite) throw Error('Seu perfil não tem permissão para atualizar a posição.');
    clientReport = await clientSnapshotRequest(context, 'POST', {
      organization_id: context.organizationId, rows: normalized, as_of: date,
      file_name: fileName, updated_by: context.userId, updated_at: new Date().toISOString()
    });
    clientNotice = 'Relatório por cliente atualizado.';
    state.dimensionView = 'map';
  } catch (error) {
    clientNotice = error.message;
  } finally {
    clientSaving = false;
    render();
  }
}

function consolidatedMapPanel(report, rows) {
  const date=report?.as_of || state.asOf;
  const file=report?.file_name || state.fileName;
  const context=[state.cloudOrgId,date,file].join('|');
  if(context!==mapSelectionContext){mapSelected.clear();mapSelectionContext=context;}
  const available=new Set(rows.map(row=>String(row.product)));
  for(const key of mapSelected)if(!available.has(key))mapSelected.delete(key);
  if(!purchaseCategories(rows).includes(mapCategory))mapCategory='';
  if(!state.cloudCanWrite)mapSelected.clear();
  const scoped=scopedMapRows(rows);
  return `<section class="lr150-category-report" aria-label="Mapa de necessidade consolidado">
    <h3>Mapa de peças, trocas e necessidade</h3>
    <p>Todos os clientes em uma lista, com uma linha por referência.${date?' Posição de '+esc(dateBr(date)):''}${file?' · '+esc(file):''}</p>
    ${state.cloudCanWrite ? `<details><summary>Atualizar base de estoque</summary><div class="lr150-period-bar">
      <label>Data da posição<input id="lr150-client-asof" type="date" max="${todayLocal()}" value="${esc(clientAsOf || todayLocal())}"></label>
      <label class="lr150-upload"><input id="lr150-client-file" type="file" accept=".csv,.txt" ${clientSaving ? 'disabled' : ''}><span>Relatório por cliente</span></label>
      <label class="lr150-upload"><input id="lr150-file" type="file" accept=".csv,.txt,.json,.xlsx,.xls"><span>Relatório consolidado</span></label>
    </div></details>` : ''}
    ${[idealMessage,clientNotice,state.uploadMessage].filter(Boolean).map(message=>`<p role="status">${esc(message)}</p>`).join('')}
    ${!decisionPreferences ? `<p role="status">${decisionPreferencesError?'Matriz de produtos indisponível. Atualize a página para tentar novamente.':'Aguardando a matriz de produtos.'}</p>` : ''}
    ${!report && legacyHasClientRows() ? '<p role="status">Envie a posição por cliente ou um relatório consolidado com uma linha por referência.</p>' : ''}
    ${state.productionError ? `<p role="status">Programado a conferir · ${esc(state.productionError)}</p>` : ''}
    <nav class="lr150-dimension-nav lr150-purchase-scenarios" aria-label="Cenário de compra">
      ${Object.entries(scenarioNames).map(([scenario,label])=>`<button type="button" id="lr150-scenario-${scenario}"
        data-purchase-scenario="${scenario}" class="${scenario===purchaseScenario?'active':''}" aria-pressed="${scenario===purchaseScenario}">${label}</button>`).join('')}
    </nav>
    <p>${purchaseScenario==='position'
      ? 'A compra considera o estoque já disponível na posição e as peças em andamento.'
      : 'A projeção usa os totais de envios e recolhimentos a receber por referência.'}</p>
    ${purchaseSummary(scoped,purchaseFilter,purchaseScenario)}
    <div class="lr150-purchase-tools"><label>Buscar peça ou referência <input id="lr150-client-search" type="search" value="${esc(clientSearch)}"></label>
      ${state.coverageReady&&window.GAO_FACTION_CAN_SEND ? '<button type="button" data-faction-new-dispatch>Autorizar e enviar à facção</button>' : ''}
      <button type="button" data-faction-track-dispatch>Pedidos da facção</button>
      <button id="lr150-export-purchases" type="button" class="lr150-export" ${scoped.some(row=>row.purchase.status==='buy')?'':'disabled'}>${purchaseScenario==='projection'?'Exportar projeção':'Exportar lista de compras'}</button>

    </div>
    <p>Vermelho até 6 trocas completas · Amarelo com 7 · Verde a partir de 8</p>
    ${mapToolsMarkup(rows,mapOptions())}
    <div data-client-dimension-results>${purchaseResults(rows,purchaseFilter,clientSearch,state.cloudCanWrite,mapOptions())}</div>
    <details><summary>Regra de compra</summary>
      <p>As trocas atuais dividem o estoque útil pela média diária. A meta cadastrada vale para o total. A reserva GAO equivale a 2 trocas. A compra usa a maior falta e desconta as peças em andamento uma vez. Na projeção, o saldo da reserva deduz os envios previstos e soma os recolhimentos informados ainda fora do estoque. A lista de compra usa a posição atual.</p>
    </details>
  </section>`;
}

async function loadSharedSnapshot(context) {
  const params = new URLSearchParams({
    select: 'rows,file_name,source_sheet,source_rule,as_of,informed_at,updated_at',
    organization_id: 'eq.' + context.organizationId,
    limit: '1'
  });
  const response = await fetch(SUPABASE_URL + '/rest/v1/' + LINEN_SNAPSHOT_TABLE + '?' + params, {
    headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + context.token },
    cache: 'no-store'
  });
  const result = await response.json().catch(() => []);
  if (!response.ok) throw Error(result.message || 'Falha ao buscar a base compartilhada.');
  return Array.isArray(result) ? result[0] || null : null;
}

async function syncSharedSnapshot({automatic = false} = {}) {
  const revision = rfidRevision;
  const snapshot = state;
  if (!state.baseRows.length || state.cloudBusy) return;
  if (!automatic && !window.confirm('Compartilhar a base RFID atualmente carregada com os usuários autorizados da GAO neste portal? A cópia será gravada no Supabase para aparecer também no tablet.')) return;
  state = { ...state, cloudBusy: true, cloudStatus: 'Sincronizando base RFID com o portal…' };
  render();
  try {
    const context = await cloudContext();
    if (!context.canWrite) throw Error('Seu perfil pode consultar a base, mas não tem permissão para sincronizar. Peça ao Administrador Geral para fazer esta primeira sincronização.');
    const response = await fetch(SUPABASE_URL + '/rest/v1/' + LINEN_SNAPSHOT_TABLE + '?on_conflict=organization_id', {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: 'Bearer ' + context.token,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=representation'
      },
      body: JSON.stringify({
        organization_id: context.organizationId,
        rows: snapshot.baseRows,
        file_name: snapshot.fileName || '',
        source_sheet: snapshot.sourceSheet || '',
        source_rule: snapshot.sourceRule || '',
        as_of: snapshot.asOf || null,
        informed_at: snapshot.informedAt || null,
        updated_at: new Date().toISOString(),
        updated_by: context.userId
      })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw Error(result.message || result.details || 'Falha ao gravar a base compartilhada.');
    const saved = Array.isArray(result) ? result[0] : result;
    if (!saved?.updated_at) throw Error('O portal não confirmou a gravação da nova base.');
    if (revision !== rfidRevision) {
      state = {...state, cloudBusy:false};
      return syncSharedSnapshot({automatic:true});
    }
    state = { ...state, cloudReady: true, cloudCanWrite: true, cloudOrgId: context.organizationId, cloudUpdatedAt: saved?.updated_at || new Date().toISOString(), needsCloudSync: false, cloudBusy: false, cloudStatus: 'Nova planilha salva no portal: '+state.fileName+'. Base atualizada para os usuários autorizados.' };
    saveCurrent();
    render();
  } catch (error) {
    if (revision !== rfidRevision) {
      state = {...state, cloudBusy:false};
      return syncSharedSnapshot({automatic:true});
    }
    state = { ...state, cloudBusy: false, cloudStatus: 'A nova planilha ainda NÃO foi salva no portal: '+(error.message || String(error)) };
    render();
  }
}

async function fetchOnlineFaction() {
 try {
  const context=await cloudContext();
  const get=async(table,fields)=>{
    const all=[], limit=500;
    for(let offset=0;;offset+=limit){
      const params=new URLSearchParams({select:fields,organization_id:'eq.'+context.organizationId,order:'id',limit,offset});
      const response=await fetch(SUPABASE_URL+'/rest/v1/'+table+'?'+params,
        {headers:{apikey:SUPABASE_KEY,Authorization:'Bearer '+context.token},cache:'no-store'});
      const page=await response.json();
      if(!response.ok||!Array.isArray(page))throw Error(page.message||'Falha ao carregar pedidos');
      all.push(...page);
      if(page.length<limit)return all;
    }
  };
  const [tracking,orders,items,returns]=await Promise.all([get('fabric_faction_tracking','product_name,product_reference,quantity,delivered,delivery_status'),get('fabric_production_orders','id,status'),get('fabric_production_order_items','id,order_id,product_reference,product_name,ordered_pieces'),get('fabric_faction_returns','order_item_id,accepted_pieces,rejected_pieces')]);
  const coverage=buildPendingProductionCoverage({tracking,orders,items,returns});
  state={...state,coverageReady:true,productionError:'',trackingMap:coverage.trackingMap,serviceOrderMap:coverage.serviceOrderMap,factionMap:coverage.totalMap,factionSource:'Pedidos em andamento registrados no sistema'};
  state.rows=applyPendingProductionCoverage(rowsWithIdeal(),coverage);
  state.factionMap=buildFactionMap(state.rows.map(row=>({PRODUTO:row.produtoNome,product_reference:row.produtoId,QUANTIDADE:row.pecasFaccao,ENTREGA:0,Status:'PENDENTE'})));
  for(const row of state.rows)if(row.produtoId)state.factionMap['ID:'+String(row.produtoId)]=row.pecasFaccao;
  saveCurrent();render();
 }catch(e){state={...state,coverageReady:false,productionError:e.message};render()}
}
window.addEventListener('gao-faction-dispatch-summary',()=>{if(route())render();});
window.addEventListener('gao-production-updated',fetchOnlineFaction);

async function load(force = false) {
  const startingRevision = rfidRevision;
  if (!force && (state.loaded || state.error)) return;
  const current = readCurrent();
  let shared = null;
  try {
    const context = await cloudContext();
    state = { ...state, cloudReady: true, cloudCanWrite: context.canWrite, cloudOrgId: context.organizationId };
    const revision = idealRevision;
    const [snapshot, references, clients] = await Promise.allSettled([loadSharedSnapshot(context), readIdealReferences(context), clientSnapshotRequest(context)]);
    if (startingRevision !== rfidRevision) return;
    if (references.status === 'fulfilled' && revision === idealRevision && !idealSaving) {
      idealReferences = references.value;
      idealMessage = '';
    } else if (references.status === 'rejected') idealMessage = references.reason.message;
    if (!clientSaving && clients.status === 'fulfilled') clientReport = clients.value;
    if (clients.status === 'rejected' && !clientReport) clientNotice = clients.reason.message;
    if (snapshot.status === 'rejected') throw snapshot.reason;
    shared = snapshot.value;
    if (shared?.rows?.length && (!current?.needsCloudSync || Date.parse(shared.updated_at) > (Date.parse(current.cloudUpdatedAt) || 0))) {
      state = {
        ...state,
        loaded: true,
        error: '',
        baseRows: shared.rows,
        rows: applyFactionToRows(rowsWithIdeal(shared.rows), current?.factionMap || {}),
        asOf: shared.as_of || '',
        informedAt: shared.informed_at || shared.as_of || '',
        sourceSheet: shared.source_sheet || 'Base RFID compartilhada',
        sourceRule: shared.source_rule || 'Base corporativa sincronizada no Supabase.',
        fileName: shared.file_name || state.fileName,
        factionMap: current?.factionMap || {},
        factionSource: current?.factionSource || '',
        cloudUpdatedAt: shared.updated_at || '',
        needsCloudSync: false,
        cloudStatus: 'Base RFID compartilhada carregada do portal.'
      };
      saveCurrent();
      fetchOnlineFaction();
      return;
    }
    state = { ...state, cloudStatus: current?.baseRows?.length ? 'Esta base está salva somente neste computador. Sincronize para abrir no tablet.' : 'Ainda não há base RFID compartilhada. Sincronize a base no computador que já tem a importação.' };
  } catch (error) {
    state = { ...state, cloudStatus: 'Sincronização indisponível: ' + (error.message || String(error)) };
  }
  if (startingRevision !== rfidRevision) return;
  if (current?.baseRows?.length) {
    state = {
      ...state,
      loaded: true,
      error: '',
      baseRows: current.baseRows,
      rows: applyFactionToRows(rowsWithIdeal(current.baseRows), current.factionMap || {}),
      asOf: current.asOf || '',
      informedAt: current.informedAt || current.asOf || '',
      sourceSheet: current.sourceSheet || 'Arquivo importado',
      sourceRule: current.sourceRule || 'Base recuperada do armazenamento local deste navegador.',
      fileName: current.fileName || state.fileName,
      factionMap: current.factionMap || {},
      factionSource: current.factionSource || '',
      cloudUpdatedAt: current.cloudUpdatedAt || '',
      needsCloudSync: state.cloudReady && (!shared || Boolean(current.needsCloudSync)),
      cloudStatus: shared && current.needsCloudSync ? 'Há uma base local mais recente que a compartilhada. Sincronize para atualizá-la para os demais dispositivos.' : state.cloudStatus
    };
    fetchOnlineFaction();
    return;
  }
  try {
    const response = await fetch(DATA, { cache: 'no-store' });
    if (!response.ok) throw Error('A base RFID não foi publicada no servidor.');
    const data = await response.json();
    if (startingRevision !== rfidRevision) return;
    const summary = summarizeRows(data.rows || []);
    if (!summary.rows.length) throw Error('O arquivo publicado está sem linhas RFID válidas.');
    state = {
      ...state,
      loaded: true,
      error: '',
      baseRows: summary.rows,
      rows: applyFactionToRows(rowsWithIdeal(summary.rows), {}),
      asOf: data.asOf || '',
      informedAt: data.informedAt || data.asOf || '',
      sourceSheet: data.sheet || '',
      sourceRule: data.rule || '',
      fileName: data.source || state.fileName,
      factionMap: {},
  trackingMap: {},
  serviceOrderMap: {},
      factionSource: 'Base incorporada do controle de produção',
      needsCloudSync: state.cloudReady
    };
    saveCurrent();
    saveHistory();
    fetchOnlineFaction();
  } catch (error) {
    state = { ...state, error: 'Nenhuma base RFID compartilhada foi encontrada. No computador que já tem a base carregada, clique em “Sincronizar base RFID para tablets”. Detalhe: ' + (error.message || String(error)) };
  }
}
function summary() {
  const dimensioning = summarizeDimensioning(state.rows);
  return {
    ...dimensioning.totals,
    total: dimensioning.totals.totalItens,
    red: dimensioning.totals.criticos,
    yellow: dimensioning.totals.atencao,
    green: state.rows.filter(row => row.criticidade === 'verde').length,
    buy: dimensioning.criticalItems.filter(row => /Compra|Comprar|Repor/.test(row.condutaDimensionamento)).length,
    pedido: dimensioning.totals.compraSugerida,
    faccao: dimensioning.totals.pecasFaccao,
    pedidoReal: dimensioning.totals.pedidoReal,
    criticalItems: dimensioning.criticalItems,
    classRows: dimensioning.classRows
  };
}

function sourceTotals() {
  const totals = state.rows.reduce((acc, row) => {
    acc.cliente += row.estoqueCliente;
    acc.area += row.areaCritica;
    acc.mercado += row.mercado;
    acc.deposito += row.estoqueGao ?? row.deposito;
    acc.processo += row.estoqueProcesso ?? (row.relave + row.qualidade + row.desengoma);
    acc.descarte += row.estoqueBloqueado;
    return acc;
  }, { cliente: 0, area: 0, mercado: 0, deposito: 0, processo: 0, descarte: 0 });
  totals.total = totals.cliente + totals.area + totals.mercado + totals.deposito + totals.processo;
  return totals;
}

function classRows() {
  return summarizeDimensioning(state.rows).classRows.slice(0, 6);
}

function applyUploadedRows(rows, fileName) {
  rows = normalizeImportedLinenRows(rows);
  if (isClientReport(rows)) return void saveClientReport(rows, fileName);
  const asOf=state.dimensionView==='map' && clientAsOf ? clientAsOf : todayLocal();
  if (state.dimensionView==='map' && (asOf>todayLocal() || asOf<(currentClientReport()?.as_of || state.asOf || ''))) {
    state={...state,uploadMessage:'Informe uma data até hoje e igual ou posterior à última posição.'};
    render();
    return;
  }
  const summary = summarizeRows(rows);
  if (!summary.rows.length) {
    state = { ...state, uploadMessage: 'Não encontrei itens identificados nessa planilha.' };
    render();
    return;
  }
  rfidRevision++;
  const decimalSample=summary.rows.find(row=>!Number.isInteger(row.mediaDiaria));
  const decimalNote=decimalSample?' Exemplo de média diária: '+br(decimalSample.mediaDiaria,2)+' pç/dia.':'';
  const detectedFactionRows = rows.filter(row => row && (row.PRODUTO || row.produto || row.Produto) && (row.QUANTIDADE !== undefined || row.quantidade !== undefined) && (row.Status !== undefined || row.status !== undefined));
  const detectedFactionMap = detectedFactionRows.length ? buildFactionMap(detectedFactionRows) : {};
  const factionMap = Object.keys(detectedFactionMap).length ? { ...state.factionMap, ...detectedFactionMap } : state.factionMap;
  state = {
    ...state,
    loaded: true,
    error: '',
    baseRows: summary.rows,
    rows: applyFactionToRows(rowsWithIdeal(summary.rows), factionMap || {}),
    fileName,
    asOf,
    informedAt: todayLocal(),
    sourceSheet: 'Arquivo importado',
    sourceRule: 'Base importada pelo usuário nesta sessão.',
    factionMap,
    factionSource: detectedFactionRows.length ? `${fileName} — facção detectada automaticamente` : state.factionSource,
    needsCloudSync: true,
    uploadMessage: `${summary.rows.length} itens carregados de ${fileName}. Decimais reconhecidos automaticamente; exibição no padrão brasileiro.${decimalNote}${detectedFactionRows.length ? ` Facção detectada: ${br(Object.values(detectedFactionMap).reduce((a, b) => a + Number(b || 0), 0))} pç pendentes.` : ''}`
  };
  saveHistory();
  saveCurrent();
  render();
  void syncSharedSnapshot({automatic:true});
  fetchOnlineFaction();
}

function readRfidFile(file) {
  if (!file) return;
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) return readExcelFile(file, 'rfid');
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const text = String(reader.result || '');
      const rows = lower.endsWith('.json') ? JSON.parse(text).rows || JSON.parse(text) : parseDelimitedRows(text);
      applyUploadedRows(Array.isArray(rows) ? rows : [], file.name);
    } catch (e) {
      state = { ...state, uploadMessage: `Não consegui ler o arquivo: ${e.message || e}` };
      render();
    }
  };
  reader.readAsText(file, 'utf-8');
}

function readExcelFile(file, kind) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      if (!window.XLSX) throw Error('Leitor Excel indisponível');
      const book = window.XLSX.read(reader.result, { type: 'array', cellDates: true });
      const sheetName = kind === 'faction' ? (book.SheetNames.find(name => /base|produção|producao/i.test(name)) || book.SheetNames[0]) : book.SheetNames[0];
      const sheet = book.Sheets[sheetName];
      const rows = window.XLSX.utils.sheet_to_json(sheet, { defval: '', raw: kind !== 'faction' });
      if (kind === 'faction') applyUploadedFaction(rows, file.name);
      else applyUploadedRows(rows, file.name);
    } catch (e) {
      state = { ...state, uploadMessage: `Não consegui ler o Excel: ${e.message || e}` };
      render();
    }
  };
  reader.onerror = () => {
    state = { ...state, uploadMessage: 'Não consegui abrir o Excel. Selecione o arquivo novamente.' };
    render();
  };
  reader.readAsArrayBuffer(file);
}

function applyUploadedFaction(rows, fileName) {
  const map = buildFactionMap(rows);
  const total = Object.values(map).reduce((sum, value) => sum + Number(value || 0), 0);
  state = {
    ...state,
    rows: applyFactionToRows(rowsWithIdeal().map(r=>({...r,pecasFaccao:0,emProducao:0})), map),
    factionMap: map,
    factionSource: fileName,
    uploadMessage: `${Object.keys(map).length} itens de facção carregados de ${fileName}. ${br(total)} pç pendentes consideradas.`
  };
  saveHistory();
  saveCurrent();
  render();
}

function readFactionFile(file) {
  if (!file) return;
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) return readExcelFile(file, 'faction');
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const text = String(reader.result || '');
      const parsed = lower.endsWith('.json') ? JSON.parse(text) : parseDelimitedRows(text);
      const rows = Array.isArray(parsed) ? parsed : (parsed.items || parsed.rows || []);
      if (parsed.byProduct && !rows.length) {
        state = {
          ...state,
          rows: applyFactionToRows(rowsWithIdeal(), parsed.byProduct),
          factionMap: parsed.byProduct,
          factionSource: file.name,
          uploadMessage: `Status de facção carregado de ${file.name}.`
        };
        render();
        return;
      }
      applyUploadedFaction(rows, file.name);
    } catch (e) {
      state = { ...state, uploadMessage: `Não consegui ler a facção: ${e.message || e}` };
      render();
    }
  };
  reader.readAsText(file, 'utf-8');
}

function downloadMovementReport() {
  const rows = listMovementItems(state.rows).filter(row => row.direcao === state.movementDirection);
  if (!rows.length) return;
  const header = ['Item', 'Categoria', 'Subcategoria', 'Origem', 'Destino', 'Quantidade sugerida', 'Consumo medio diario', 'Circulacao sem deposito', 'Trocas sem deposito', 'Trocas ideais', 'Meta circulacao em pecas', 'Excedente circulacao', 'Tolerancia retirada', 'Mercado atual', 'Estoque GAO atual'];
  const csv = [header, ...rows.map(row => [row.produtoNome, row.categoria, row.subcategoria, row.origem, row.destino, row.quantidade, row.mediaDiaria, row.estoqueCirculacao, row.trocasCirculacao, row.trocasIdeal, row.metaCirculacao, row.excedenteCirculacao, row.direcao === 'return' ? 30 : 0, row.mercadoAtual, row.deposito])]
    .map(line => line.map(value => `"${formatLinenCsvValue(value).replace(/"/g, '""')}"`).join(';'))
    .join('\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${state.movementDirection === 'supply' ? 'abastecer-mercado' : 'retirar-excedente'}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function dashboardView(s, totals, movementItems, asOf) {
  const supply = movementItems.filter(row => row.direcao === 'supply').reduce((sum, row) => sum + row.quantidade, 0);
  const returns = movementItems.filter(row => row.direcao === 'return').reduce((sum, row) => sum + row.quantidade, 0);
  const maxOrder = Math.max(...(s.criticalItems || []).map(row => row.pedidoReal || 0), 1);
  const critical = (s.criticalItems || []).slice(0, 5);
  const pct = (value, total) => `${Math.max(0, Math.min(100, total ? value / total * 100 : 0)).toFixed(2)}%`;
  return `<div class="lr150-dashboard">
    <div class="lr150-dashboard-head"><div><b>Painel de gestão à vista</b><small>Leitura executiva da base de ${esc(asOf || 'data não informada')}</small></div><span class="lr150-dashboard-source">${br(s.total)} itens analisados</span></div>
    <div class="lr150-dashboard-cards">
      <div class="lr150-dash-card"><small>Pedido real</small><strong>${br(s.pedidoReal)} <em>pç</em></strong><span>após facção</span></div>
      <div class="lr150-dash-card"><small>Levar ao mercado</small><strong>${br(supply)} <em>pç</em></strong><span>Depósito GAO → Mercado</span></div>
      <div class="lr150-dash-card"><small>Retirar excedente</small><strong>${br(returns)} <em>pç</em></strong><span>Mercado → Depósito</span></div>
      <div class="lr150-dash-card"><small>Itens críticos</small><strong>${br(s.red)}</strong><span>${br(s.yellow)} em atenção</span></div>
    </div>
    <div class="lr150-dash-grid">
      <section class="lr150-dash-panel"><div class="lr150-dash-title"><b>Visão geral da criticidade</b><span>${br(s.total)} itens</span></div><div class="lr150-crit-track"><i style="width:${pct(s.red,s.total)};background:#dc2626"></i><i style="width:${pct(s.yellow,s.total)};background:#e4b32e"></i><i style="width:${pct(s.green,s.total)};background:#2b9a67"></i></div><div class="lr150-crit-legend"><span><i style="background:#dc2626"></i>${br(s.red)} críticos</span><span><i style="background:#e4b32e"></i>${br(s.yellow)} atenção</span><span><i style="background:#2b9a67"></i>${br(s.green)} verde</span></div><p class="lr150-dash-note">A ordem de análise começa pelos críticos, depois atenção e, por fim, os itens verdes.</p></section>
      <section class="lr150-dash-panel"><div class="lr150-dash-title"><b>Onde está o estoque</b><span>${br(totals.total)} pç úteis</span></div><div class="lr150-stock-lines"><span><label>Cliente + área crítica</label><b>${br(totals.cliente + totals.area)}</b><i><em style="width:${pct(totals.cliente + totals.area, totals.total)}"></em></i></span><span><label>Mercado</label><b>${br(totals.mercado)}</b><i><em style="width:${pct(totals.mercado, totals.total)}"></em></i></span><span><label>Depósito GAO</label><b>${br(totals.deposito)}</b><i><em style="width:${pct(totals.deposito, totals.total)}"></em></i></span><span><label>Processo</label><b>${br(totals.processo)}</b><i><em style="width:${pct(totals.processo, totals.total)}"></em></i></span></div></section>
    </div>
    <div class="lr150-dash-grid">
      <section class="lr150-dash-panel"><div class="lr150-dash-title"><div><b>Críticos: o que tratar primeiro</b><small>Pedido real por item</small></div><button type="button" data-dimension-view="map">Abrir mapa completo →</button></div>${critical.length ? critical.map(row => `<div class="lr150-critical-row"><span><b>${esc(row.produtoNome)}</b><small>${br(row.trocasTotais,1)} trocas atuais · ideal ${br(row.trocaReferencia,1)}</small></span><strong>${br(row.pedidoReal)} pç</strong><i><em style="width:${Math.max(4, Math.min(100, (row.pedidoReal || 0) / maxOrder * 100))}%"></em></i></div>`).join('') : '<p class="lr150-dash-note">Nenhum item crítico na base atual.</p>'}</section>
      <section class="lr150-dash-panel"><div class="lr150-dash-title"><div><b>Movimentações sugeridas</b><small>Fluxos calculados pela regra aprovada</small></div><button type="button" data-dimension-view="movements">Abrir movimentação →</button></div><div class="lr150-flow"><span><b>GAO → Mercado</b><strong>${br(supply)} pç</strong><small>abastecimento</small></span><span><b>Mercado → GAO</b><strong>${br(returns)} pç</strong><small>excedente menos 30</small></span></div><p class="lr150-dash-note">A retirada deve preservar a reserva de consumo definida na tela operacional.</p></section>
    </div>
    <div class="lr150-history-box"><div><b>Histórico de posições</b><small>Cada importação fica registrada com data, estoque central e decisão de movimentação.</small></div>${readHistory().slice(0,6).map(h => `<span><strong>${esc(dateBr(h.asOf))}</strong><small>${esc(h.label)}</small><em>${br(h.estoque)} pç úteis · ${br(h.pedidoReal)} pç pedido · ${br(h.supply)} pç GAO→Mercado</em></span>`).join('') || '<p>Nenhuma posição histórica salva ainda.</p>'}</div>
    <div class="lr150-dash-footer"><span>Fonte: ${esc(state.fileName)}${state.sourceSheet ? ` · aba ${esc(state.sourceSheet)}` : ''}</span><span>Costura permanece fora do estoque útil para avaliação técnica.</span><span>Histórico persistido neste navegador.</span></div>
  </div>`;
}

function textileMenu(){return `    <nav class="lr150-dimension-nav" aria-label="Enxoval e tecidos">
<button type="button" data-fw-tab="overview">Painel</button>
<button type="button" data-fw-tab="buying">Necessidades</button>
<button type="button" data-fw-tab="purchases">Compras</button>
<button type="button" data-fw-tab="stock">Estoques</button>
<button type="button" data-fw-tab="production">Ordens de produção</button>
<button type="button" data-fw-tab="cost">Custos</button>
<button type="button" data-fw-buy-tool="catalog">Catálogo de enxoval</button>
<button type="button" data-fw-tab="workbook">Importação da planilha</button>
<button type="button" data-dimension-view="map">Mapa de peças, trocas e necessidade</button>
<button type="button" data-dimension-view="movements">Movimentações</button>
<button type="button" data-dimension-view="imports">Importação RFID</button>
</nav>`;}

const returnToolbar = '<div class="lr150-return"><button type="button" data-fw-back>← Voltar</button></div>';
function panel(mapRows, mapReport) {
  const report = currentClientReport();
  if ((state.loaded || mapReport) && state.dimensionView === 'map') {
    return `<section class="lr150-shell">${textileMenu()}${returnToolbar}${consolidatedMapPanel(mapReport, mapRows)}</section>`;
  }
  if (state.loaded && (report || legacyHasClientRows()) && state.dimensionView === 'movements') {
    return `<section class="lr150-shell">${textileMenu()}${returnToolbar}
      <p>As sugestões de transferência aguardam a conciliação dos saldos com suas carteiras.</p>
      <details id="lr150-movement-records"><summary>Pendências e histórico</summary><div id="gao-linen-operations"></div></details></section>`;
  }
  if (state.error) return `${textileMenu()}<div class="lr150-shell error">${returnToolbar}<strong>Curva RFID indisponível</strong><p>${esc(state.error)}</p><p>Os arquivos-base do RFID não estão publicados neste endereço. Para recuperar os dados sem inventar números, envie o relatório RFID original em CSV, JSON ou Excel:</p><label class="lr150-upload"><input id="lr150-file" type="file" accept=".csv,.txt,.json,.xlsx,.xls"><span>Selecionar relatório RFID</span></label>${state.uploadMessage ? `<div class="lr150-message">${esc(state.uploadMessage)}</div>` : ''}<small style="display:block;margin-top:10px;color:#54708e">A planilha de produção da facção é separada e não substitui o relatório RFID.</small></div>`;
  if (!state.loaded) return '<div class="lr150-shell">Carregando curva RFID...</div>';
  const s = summary();
  const totals = sourceTotals();
  const movementItems = listMovementItems(state.rows);
  const movementTotal = movementItems.reduce((sum, row) => sum + row.quantidade, 0);
  const supplyItems = movementItems.filter(row => row.direcao === 'supply');
  const returnItems = movementItems.filter(row => row.direcao === 'return');
  const supplying = state.movementDirection === 'supply';
  const selectedMovements = supplying ? supplyItems : returnItems;
  const selectedTotal = selectedMovements.reduce((sum, row) => sum + row.quantidade, 0);
  const asOf = dateBr(state.asOf);
  const informedAt = dateBr(state.informedAt || state.asOf);
  const sourceInfo = [
    state.fileName,
    state.sourceSheet ? `aba ${state.sourceSheet}` : '',
    informedAt ? `Data das informações: ${informedAt}` : '',
    asOf && asOf !== informedAt ? `base ${asOf}` : ''
  ].filter(Boolean).join(' • ');
  return `<section class="lr150-shell">
    ${textileMenu()}
    ${returnToolbar}
    <div class="lr150-message">Trocas = estoque útil ÷ estoque ideal. Necessidade = mínimo de trocas × estoque ideal − estoque útil. Costura e estoque lavanderia excluídos. Se a base antiga não possui estoque ideal, importe novamente o Excel.</div>
    ${idealMessage ? `<div class="lr150-message" role="status">${esc(idealMessage)}</div>` : ''}
    ${!state.coverageReady?`<div class="lr150-message" role="status">${state.productionError?'Pedidos em andamento não atualizados: '+esc(state.productionError)+'. Aguarde a atualização antes de emitir novo pedido.':'Carregando pedidos em andamento para conferir a necessidade…'}</div>`:''}
${state.dimensionView === 'imports' ? `
    <div class="lr150-top">
      <div>
        <p>RFID</p>
        <h3>Atualizar planilha do enxoval</h3>
        <small>${esc(sourceInfo)} • ${s.total} itens • ${s.red} críticos • ${s.yellow} atenção • ${br(s.pedido)} pç necessidade • ${br(s.pedidoReal)} pç pedido real</small>
      </div>
      <label class="lr150-upload">
        <input id="lr150-file" type="file" accept=".csv,.txt,.json,.xlsx,.xls">
        <span>Importar Excel / CSV RFID</span>
      </label>

    </div>
    ${state.cloudStatus ? `<div class="lr150-message" role="status">${esc(state.cloudStatus)}</div>` : ''}
    ${state.cloudReady && state.needsCloudSync && state.cloudCanWrite ? `<button id="lr150-sync-cloud" type="button" class="lr150-export" ${state.cloudBusy ? 'disabled' : ''}>${state.cloudBusy ? 'Sincronizando…' : 'Sincronizar base RFID para tablets'}</button>` : ''}
    ${state.uploadMessage ? `<div class="lr150-message">${esc(state.uploadMessage)}</div>` : ''}

    <div class="lr150-period-bar"><label>Data da posição<select id="lr150-asof-filter"><option value="${esc(state.asOf)}">${esc(informedAt || 'Não informada')}</option></select></label><label>Histórico<select id="lr150-history-select"><option value="">${readHistory().length ? 'Escolha uma base salva' : 'Nenhuma base salva'}</option>${readHistory().map(h => `<option value="${esc(h.id)}">${esc(dateBr(h.asOf))} — ${esc(h.label)}</option>`).join('')}</select></label><button id="lr150-delete-history" type="button" class="lr150-danger">Excluir selecionada</button><button id="lr150-delete-all-history" type="button" class="lr150-danger">Excluir todas</button><button id="lr150-reset-current" type="button" class="lr150-danger">Excluir base atual</button><span>${readHistory().length > 1 ? `Histórico local: ${readHistory().length} bases. As novas importações entram automaticamente na comparação.` : 'A próxima importação será salva automaticamente para comparação.'}</span></div>
    ` : ''}
    ${state.dimensionView === 'dashboard' ? dashboardView(s, totals, movementItems, informedAt) : ''}
    ${state.dimensionView === 'movements' ? `<div class="lr150-category-report lr150-movement-report">
      <p class="lr150-movement-rule">Posição: ${esc(informedAt || 'data não informada')}</p>
      <nav class="lr150-movement-nav" aria-label="Operação de movimentação">
        <button type="button" data-movement-direction="supply" class="${supplying ? 'active' : ''}" aria-pressed="${supplying}"><b>Abastecer mercado</b><span>Estoque GAO → Mercado</span><small>${br(supplyItems.length)} itens • ${br(supplyItems.reduce((sum, row) => sum + row.quantidade, 0))} pç</small></button>
        <button type="button" data-movement-direction="return" class="${!supplying ? 'active' : ''}" aria-pressed="${!supplying}"><b>Retirar excedente</b><span>Mercado → Estoque GAO</span><small>${br(returnItems.length)} itens • ${br(returnItems.reduce((sum, row) => sum + row.quantidade, 0))} pç</small></button>
      </nav>
      <div class="lr150-order-head">
        <span><b>${supplying ? 'Retirar do estoque GAO e levar ao mercado' : 'Retirar do mercado e guardar no estoque GAO'}</b><small>${br(selectedMovements.length)} itens • ${br(selectedTotal)} pç a transferir</small></span>
        <div class="lr150-order-actions">
          <button id="lr150-toggle-movement" type="button" class="lr150-collapse">${state.movementListOpen ? 'Recolher lista' : 'Expandir lista'} <i>${state.movementListOpen ? '↑' : '↓'}</i></button>
          <button id="lr150-export-movement" type="button" class="lr150-export" ${selectedMovements.length ? '' : 'disabled'}>Extrair esta lista</button>
        </div>
      </div>
      <div class="lr150-movement-flags"><span class="${supplying ? 'critical' : 'neutral'}"><i></i>${supplying ? `${br(supplyItems.length)} itens com mercado crítico` : `${br(returnItems.length)} itens com retirada indicada`}</span><span><i></i>${supplying ? `Estoque GAO disponível: ${br(supplyItems.reduce((sum, row) => sum + row.deposito, 0))} pç` : 'Reserva de 30 peças preservada'}</span><span><i></i>${supplying ? 'Priorizar itens abaixo da meta' : 'Não retirar excedente até 30 peças'}</span></div>
      <p class="lr150-movement-rule">Circulação = cliente + área crítica + mercado + relave + qualidade + desengoma, sem depósito e sem costura. ${supplying ? 'Enviar a falta para atingir as trocas ideais, limitado ao saldo do estoque GAO.' : 'Retirar o excedente acima das trocas ideais menos 30 peças, limitado ao saldo do mercado. Excedente de até 30 peças não gera retirada.'}</p>
      ${state.movementListOpen ? `
      <table class="lr150-movement-items">
        <thead><tr><th>Peça / categoria</th><th>Indicação</th><th>Mercado atual</th><th>Trocas em circulação<br>Atual / Ideal</th><th>Estoque GAO atual</th>${supplying ? '<th>Necessidade total</th><th>Enviar agora</th><th>Saldo pendente</th>' : '<th>Retirar do mercado<br>(sugerido)</th><th>Excedente calculado</th>'}</tr></thead>
        <tbody>${selectedMovements.length ? selectedMovements.map(row => `<tr data-movement-row="${row.direcao}"><td><strong>${esc(row.produtoNome)}</strong><small>${esc(row.categoria)} • ${esc(row.subcategoria)}</small></td><td><span class="lr150-movement-status ${supplying ? 'supply' : 'return'}"><i></i>${supplying ? 'Mercado crítico' : 'Retirada indicada'}</span><small>${supplying ? (row.saldoPendente > 0 ? 'Atendimento parcial — ainda falta estoque GAO' : 'Necessidade atendida') : 'Excedente acima da reserva'}</small></td><td>${br(row.mercadoAtual)} pç</td><td><strong>${br(row.trocasCirculacao, 1)} / ${br(row.trocasIdeal, 1)}</strong><small>${br(row.estoqueCirculacao)} / ${br(row.metaCirculacao)} pç</small></td><td>${br(row.deposito)} pç</td>${supplying ? `<td>${br(row.necessidadeMovimento)} pç</td><td class="lr150-transfer-qty"><strong>${br(row.quantidade)} pç</strong></td><td class="lr150-pending-qty"><strong>${br(row.saldoPendente)} pç</strong><small>${row.saldoPendente > 0 ? 'Aguardando produção/entrada' : 'Sem saldo pendente'}</small></td>` : `<td class="lr150-transfer-qty"><strong>${br(row.quantidade)} pç</strong></td><td>${br(row.excedenteCirculacao)} pç<small>Descontar 30 pç</small></td>`}</tr>`).join('') : `<tr><td colspan="${supplying ? 8 : 7}">${supplying ? 'Nenhum item com falta em circulação e saldo no estoque GAO para envio.' : 'Nenhum item com excedente em circulação acima de 30 peças e saldo no mercado para retirada.'}</td></tr>`}</tbody>
      </table>
      ` : '<div class="lr150-collapsed-note">Lista recolhida. Clique em “Expandir lista” para abrir novamente.</div>'}
      <details id="lr150-movement-records"><summary>Pendências e histórico</summary><div id="gao-linen-operations"></div></details>
    </div>
    ` : ''}
  </section>`;
}

function bindIdealInputs() {
  document.querySelectorAll('.lr150-ideal-input').forEach(input => {
    input.disabled=idealSaving;
    input.addEventListener('change', editIdealReference);
    input.addEventListener('keydown', event => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      void editIdealReference(event);
    });
  });
}

function bind(mapRows) {
  const bindMap=()=>{
    const root=document.querySelector('[aria-label="Mapa de necessidade consolidado"]');
    if(root)bindMapTools(root,{rows:mapRows,filter:purchaseFilter,search:clientSearch,...mapOptions(),
      onCategory:value=>{mapCategory=value;refreshMapDisplay();},
      onValue:value=>{mapIdealValue=value;},onSave:value=>applyMapIdeals(mapRows,value)});
  };
  const bindPurchaseFilters=()=>document.querySelectorAll('[data-consolidated-filter]').forEach(button=>{
    button.onclick=()=>{purchaseFilter=button.dataset.consolidatedFilter;render();};
  });
  const refreshMapDisplay=()=>{
    document.querySelector('[data-client-dimension-results]').innerHTML=purchaseResults(mapRows,purchaseFilter,clientSearch,state.cloudCanWrite,mapOptions());
    const summary=document.querySelector('.lr150-purchase-summary');
    if(summary)summary.outerHTML=purchaseSummary(scopedMapRows(mapRows),purchaseFilter,purchaseScenario);
    const exportButton=document.querySelector('#lr150-export-purchases');
    if(exportButton)exportButton.disabled=!scopedMapRows(mapRows).some(row=>row.purchase.status==='buy');
    bindPurchaseFilters();bindIdealInputs();bindMap();
  };
  document.querySelectorAll('[data-purchase-scenario]').forEach(button => {
    button.onclick = () => {
      if (purchaseScenario===button.dataset.purchaseScenario) return;
      purchaseScenario=button.dataset.purchaseScenario;
      purchaseFilter='all';
      render();
    };
  });
  bindPurchaseFilters();bindMap();
  const search = document.querySelector('#lr150-client-search');
  if (search) search.oninput = () => {
    clientSearch = search.value;
    refreshMapDisplay();
  };
  const exportCsv=(csv,name)=>{
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const link=document.createElement('a');
    link.href=url;
    link.download=name+'.csv';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  const exportPurchases = document.querySelector('#lr150-export-purchases');
  if (exportPurchases) exportPurchases.onclick=()=>exportCsv(purchaseCsv(scopedMapRows(mapRows),purchaseScenario),
    purchaseScenario==='projection'?'projecao-com-movimentacoes':'lista-compras-posicao-atual');
  const clientDate = document.querySelector('#lr150-client-asof');
  if (clientDate) clientDate.onchange = () => { clientAsOf = clientDate.value; };
  const clientFile = document.querySelector('#lr150-client-file');
  if (clientFile) clientFile.onchange = async () => {
    const file = clientFile.files[0];
    clientFile.value = '';
    if (!file) return;
    try {
      await saveClientReport(parseDelimitedRows(await file.text()), file.name);
    } catch (error) {
      clientNotice = error.message;
      render();
    }
  };
 document.querySelectorAll('[data-dimension-view]').forEach(b=>b.classList.toggle('active',b.dataset.dimensionView===state.dimensionView));
  document.querySelectorAll('[data-movement-direction]').forEach(button => button.addEventListener('click', event => {
    const movementDirection = event.currentTarget.dataset.movementDirection;
    if (!['supply', 'return'].includes(movementDirection) || movementDirection === state.movementDirection) return;
    state = { ...state, movementDirection, movementListOpen: true };
    render();
  }));
  document.querySelectorAll('[data-dimension-view]').forEach(button => button.addEventListener('click', event => {
    const dimensionView = event.currentTarget.dataset.dimensionView;
    if (!['map', 'movements', 'imports'].includes(dimensionView) || dimensionView === state.dimensionView) return;
    state = { ...state, dimensionView, openFilter: '' };
    render();
  }));
  document.querySelector('#lr150-sync-cloud')?.addEventListener('click', syncSharedSnapshot);
  const rfidInput = document.querySelector('#lr150-file');
  if (rfidInput) {
    rfidInput.onchange = event => readRfidFile(event.target.files?.[0]);
    rfidInput.onclick = () => { rfidInput.value = ''; };
  }
  const factionInput = document.querySelector('#lr150-faction-file');
  if (factionInput) factionInput.onchange = event => readFactionFile(event.target.files?.[0]);
  bindIdealInputs();
  document.querySelector('#lr150-history-select')?.addEventListener('change', event => {
    const h = readHistory().find(item => item.id === event.target.value);
    if (!h) return;
    state = { ...state, uploadMessage: `Base histórica selecionada: ${dateBr(h.asOf)} — ${h.label}. Atual: ${br(summary().pedidoReal)} pç a pedir; histórico: ${br(h.pedidoReal)} pç.` };
    render();
  });
  document.querySelector('#lr150-delete-history')?.addEventListener('click', deleteSelectedHistory);
  document.querySelector('#lr150-delete-all-history')?.addEventListener('click', deleteAllHistory);
  document.querySelector('#lr150-reset-current')?.addEventListener('click', resetCurrentBase);
  document.querySelector('#lr150-export-movement')?.addEventListener('click', downloadMovementReport);
  document.querySelector('#lr150-toggle-movement')?.addEventListener('click', () => {
    state = { ...state, movementListOpen: !state.movementListOpen };
    render();
  });

}

function hideLegacyDimensioningForm(shell) {
  let node = shell.nextElementSibling;
  while (node) {
    node.style.display = 'none';
    node.dataset.lr150HiddenLegacy = 'true';
    node = node.nextElementSibling;
  }
}

function findSideMenu() {
  const candidates = [...document.querySelectorAll('.sidebar, aside, nav, [class*="sidebar"], [class*="side-bar"]')];
  return candidates.find(item => {
    const text = item.textContent || '';
    return item.offsetHeight > 180 && (/Gestão de Estoque|Gestao de Estoque|Gestão integrada|MONITORAMENTO|Portal/i.test(text) || item.classList.contains('sidebar'));
  });
}

function mountMenuToggle() {
  const menu = findSideMenu();
  if (!menu) return;
  menu.classList.add('gao-menu-shell');
  let button = menu.querySelector('.gao-menu-toggle');
  if (!button) {
    button = document.createElement('button');
    button.type = 'button';
    button.className = 'gao-menu-toggle';
    button.setAttribute('aria-label', 'Recolher menu');
    menu.appendChild(button);
  }
  const collapsed = document.body.classList.contains('gao-menu-collapsed');
  button.textContent = collapsed ? '»' : '«';
  button.title = collapsed ? 'Expandir menu' : 'Recolher menu';
  button.onclick = () => {
    const nextCollapsed = !document.body.classList.contains('gao-menu-collapsed');
    document.body.classList.toggle('gao-menu-collapsed', nextCollapsed);
    button.textContent = nextCollapsed ? '»' : '«';
    button.title = nextCollapsed ? 'Expandir menu' : 'Recolher menu';
    button.setAttribute('aria-label', button.title);
  };
}

function mountTextileSubmenu(shell) {
  const nav = shell.querySelector('.lr150-dimension-nav');
  const moduleLink = document.querySelector('.gao-nav > a[href="/enxoval-tecidos"]');
  if (!nav || !moduleLink) return;
  document.querySelector('.gao-textile-subnav')?.remove();
  nav.classList.add('gao-textile-subnav');
  nav.setAttribute('aria-label', 'Submenu Enxoval e Tecidos');
  if(window.GAONavigation){
    nav.querySelectorAll('[data-fw-tab="workbook"],[data-dimension-view="imports"]').forEach(button=>{button.hidden=true;button.style.setProperty('display','none','important');});
  }
  if(window.GAONavigation){const target=document.querySelector('[data-nav-extension="enxoval"]');if(target)target.appendChild(nav);}else moduleLink.after(nav);
}

function render() {
  if (!route()) {
    document.querySelector('#gao-linen-risk-shell')?.remove();
    document.querySelector('.gao-textile-subnav')?.remove();
    return;
  }
  const panelHost = document.querySelector('.page-stack .data-panel');
  const heading = panelHost?.querySelector('.section-heading');
  if (!panelHost || !heading) return;
  const loadingStatus = heading.querySelector('p');
  if (loadingStatus) {
    if (state.error) loadingStatus.textContent = 'Base RFID não carregada';
    else if (state.loaded) loadingStatus.textContent = `${br(state.baseRows.length)} itens carregados${state.asOf ? ` • posição ${dateBr(state.asOf)}` : ''}`;
    else loadingStatus.textContent = 'Carregando base RFID…';
  }
  let shell = document.querySelector('#gao-linen-risk-shell');
  if (!shell) {
    shell = document.createElement('div');
    shell.id = 'gao-linen-risk-shell';
    heading.after(shell);
  }
  const activeId = document.activeElement?.id || '';
  const activeStart = document.activeElement?.selectionStart;
  const report = currentClientReport();
  const useAggregate = !legacyHasClientRows() && state.rows.some(row=>row.estoqueProjecaoCompleto
    && row.sugestaoEnvioProjecao!=null)
    && (!report || (report.as_of<=state.asOf && !report.rows.every(row=>row.shipment!=null)));
  const mapReport = useAggregate ? null : report;
  const rows = mapReport ? dimensionByClient(mapReport.rows, idealReferences, true)
    : legacyHasClientRows() ? [] : state.rows.filter(row=>row.produtoId).map(row=>aggregatePurchaseRow(row));
  const mapRows = decisionPreferences ? rows.filter(row=>!decisionPreferences.references.has(row.product))
    .map(row=>{
      const reference={produtoId:row.product,produtoNome:row.name};
      const pendingTracking=factionQuantityFor(reference,state.trackingMap);
      const pendingServiceOrders=factionQuantityFor(reference,state.serviceOrderMap);
      const programmed=state.coverageReady ? pendingTracking+pendingServiceOrders : null;
      const positionPurchase=consolidatedPurchase({...row,programmed});
      return {...row,programmed,pendingTracking,pendingServiceOrders,positionPurchase,
        dispatchSummary:window.GAO_FACTION_DISPATCH_SUMMARY?.get(String(row.product)),
        canDispatch:window.GAO_FACTION_CAN_SEND===true,
        purchase:purchaseScenario==='projection' ? consolidatedPurchase({...row,programmed},'projection') : positionPurchase};
    }) : [];
  window.GAO_FACTION_MAP_DEMAND = {
    scenario:purchaseScenario,
    asOf:mapReport?.as_of || state.asOf,
    rows:mapRows.filter(row=>row.purchase.status==='buy').map(row=>({
      reference:String(row.product),name:row.name,quantity:row.purchase.quantityToBuy
    }))
  };
  window.GAO_LINEN_SOURCE_UPDATED_AT = mapReport ? null : state.cloudUpdatedAt || null;
  window.GAO_LINEN_NEED_SNAPSHOT = mapRows.map(row=>{
    const p=row.positionPurchase;
    const actionable=p.status==='buy';
    const quantity=actionable ? p.quantityToBuy : 0;
    return {produtoId:row.product,produtoNome:row.name,calculoDisponivel:actionable||p.status==='none',
      pedidoReal:quantity,estoqueUtil:row.central==null ? null : row.clientStock+row.central,
      estoqueGao:row.stockAtLocations.depot,trocaReferencia:row.ideal,metaTrocas:p.totalTarget,
      coverageReady:state.coverageReady,necessidade:actionable ? quantity+row.programmed : 0,
      pendingTracking:row.pendingTracking,pendingServiceOrders:row.pendingServiceOrders,
      needWithoutTracking:actionable ? quantity+row.pendingServiceOrders : 0,asOf:mapReport?.as_of || state.asOf};
  });
  const recordsOpen = shell.querySelector('#lr150-movement-records')?.open;
  // A focus refresh can run while the native file picker is open. Keep its
  // original input connected to the new view so the eventual change is handled.
  const fileInputs = [...shell.querySelectorAll('input[type="file"][id]')];
  shell.innerHTML = panel(mapRows,mapReport);
  for (const input of fileInputs) {
    const replacement = shell.querySelector('#' + input.id);
    if (replacement) replacement.replaceWith(input);
  }
  if (recordsOpen && shell.querySelector('#lr150-movement-records')) shell.querySelector('#lr150-movement-records').open = true;
  mountTextileSubmenu(shell);
  bind(mapRows);
  if (activeId.startsWith('lr150-')) {
    const active = document.getElementById(activeId);
    active?.focus();
    if (active && typeof active.setSelectionRange === 'function' && activeStart !== null) {
      active.setSelectionRange(activeStart, activeStart);
    }
  }
  hideLegacyDimensioningForm(shell);
}

async function mount() {
  render();
  if (!route()) return;
  await Promise.all([load(), refreshDecisionPreferences()]);
  render();
}

const css = document.createElement('style');
css.textContent = `.lr150-shell{border:1px solid #d7e4ef;border-radius:10px;background:#f8fbff;padding:10px 12px;margin:10px 0 12px;color:#082d52}.lr150-shell.error{background:#fff5f5;color:#a32626}.lr150-top{display:flex;align-items:center;justify-content:space-between;gap:12px}.lr150-top p{margin:0 0 2px;color:#0879c9;font-size:10px;letter-spacing:.12em;font-weight:900}.lr150-top h3{margin:0;font-size:15px;color:#082d52}.lr150-top small{display:block;color:#607d9b;margin-top:2px;font-size:12px}.lr150-upload{position:relative;display:inline-flex;align-items:center;justify-content:center;border:1px solid #3188cc;background:#3188cc;color:#fff;border-radius:999px;padding:8px 12px;font-weight:900;cursor:pointer;white-space:nowrap}.lr150-upload input{position:absolute;inset:0;opacity:0;cursor:pointer}.lr150-message{margin-top:8px;border:1px solid #b9d1e8;background:#fff;border-radius:8px;padding:8px 10px;color:#174a78;font-size:12px}.lr150-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:8px}.lr150-box{border:1px solid #d7e4ef;border-radius:8px;background:#fff;padding:10px 12px}.lr150-box b,.lr150-table-head b{display:block;color:#082d52;margin-bottom:6px}.lr150-box span{display:block;color:#54708e;font-size:12px;line-height:1.45}.lr150-box i,.lr150-color-legend i{display:inline-block;width:10px;height:10px;border-radius:999px;margin-right:6px}.lr150-box i.bad,.lr150-color-legend i.bad{background:#dc2626}.lr150-box i.warn,.lr150-color-legend i.warn{background:#f2b705}.lr150-box i.ok,.lr150-color-legend i.ok{background:#22a05a}.lr150-rule{display:grid!important;grid-template-columns:18px 58px 1fr;align-items:center;gap:4px;min-height:20px}.lr150-rule strong{color:#082d52}.lr150-rule em{font-style:normal;color:#54708e}.lr150-table-wrap{border:1px solid #d7e4ef;border-radius:8px;background:#fff;padding:9px 10px;margin-top:8px;overflow:auto}.lr150-table-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}.lr150-color-legend{display:flex;flex-wrap:wrap;gap:7px;justify-content:flex-end;color:#54708e;font-size:11px}.lr150-color-legend span{display:inline-flex;align-items:center;border:1px solid #e1ebf3;border-radius:999px;background:#fbfdff;padding:5px 8px}.lr150-legend{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 9px;color:#54708e;font-size:11px}.lr150-legend span{border:1px solid #e1ebf3;border-radius:999px;padding:4px 7px}.lr150-toolbar{display:grid;grid-template-columns:2fr 1fr 1fr repeat(3,minmax(120px,1fr));gap:7px;margin:9px 0 10px}.lr150-table{width:100%;border-collapse:collapse;font-size:12px;table-layout:fixed}.lr150-table th{position:sticky;z-index:1;text-align:center;color:#54708e;background:#f3f8fd;border-bottom:1px solid #d7e4ef;padding:7px 8px}.lr150-label-row th{top:0;font-size:11px;font-weight:900}.lr150-control{width:100%;min-width:0;border:1px solid #b9d1e8;border-radius:999px;background:#fff;color:#082d52;padding:7px 9px;font-size:11px;font-weight:800}.lr150-table th:nth-child(1),.lr150-table td:nth-child(1){width:230px}.lr150-table th:nth-child(2),.lr150-table td:nth-child(2){width:42%}.lr150-table th:nth-child(3),.lr150-table td:nth-child(3){width:22%}.lr150-table th:nth-child(4),.lr150-table td:nth-child(4){width:190px}.lr150-table th:nth-child(n+2),.lr150-table td:nth-child(n+2){border-left:1px solid #edf4fb}.lr150-table td{border-bottom:1px solid #eef4f9;padding:10px 8px;vertical-align:top;color:#22425f;overflow-wrap:normal}.lr150-table td small{display:block;color:#7890a8;margin:2px 0 6px}.lr150-row-vermelho td:first-child{border-left:5px solid #dc2626}.lr150-row-amarelo td:first-child{border-left:5px solid #f2b705}.lr150-row-verde td:first-child{border-left:5px solid #22a05a}.lr150-empty{text-align:center;color:#607d9b;padding:18px!important}.lr150-pill{display:inline-flex;border-radius:999px;padding:4px 7px;font-weight:800;text-transform:capitalize;background:#e8f1f9;color:#174a78}.lr150-pill.vermelho{background:#fee2e2;color:#b91c1c}.lr150-pill.amarelo{background:#fff4c7;color:#805600}.lr150-pill.verde{background:#dcfce7;color:#166534}.lr150-data-grid{display:grid;grid-template-columns:repeat(4,minmax(76px,1fr));gap:6px}.lr150-data-grid-tight{grid-template-columns:repeat(2,minmax(82px,1fr))}.lr150-data-grid span,.lr150-decision span{display:block;border:1px solid #e1ebf3;border-radius:7px;background:#fbfdff;padding:6px 7px;color:#22425f;white-space:nowrap}.lr150-data-grid .lr150-group-start{border-left:3px solid #dbeafe}.lr150-data-grid .lr150-discard{background:#fff7ed!important;border-color:#fed7aa!important}.lr150-data-grid .lr150-total-card{grid-column:4}.lr150-data-grid-tight .lr150-total-card{grid-column:2}.lr150-data-grid b,.lr150-decision b{display:block;color:#54708e;font-size:10px;text-transform:uppercase;letter-spacing:.04em;margin-bottom:2px}.lr150-data-grid .strong,.lr150-decision strong{background:#eef7ff;border-color:#b9d1e8;color:#082d52;font-weight:900}.lr150-decision{display:grid;gap:6px}.lr150-decision strong{display:block;border-radius:8px;padding:8px 9px;font-size:14px;text-align:center}.lr150-order-qty{font-size:13px}@media(max-width:1100px){.lr150-top,.lr150-table-head{align-items:flex-start;flex-direction:column}.lr150-color-legend{justify-content:flex-start}.lr150-grid{grid-template-columns:1fr}.lr150-toolbar{grid-template-columns:1fr 1fr}.lr150-table{min-width:1060px}.lr150-data-grid{grid-template-columns:repeat(3,minmax(82px,1fr))}}`;
css.textContent += `.lr150-upload-alt{border-color:#0f5f9c;background:#fff;color:#0f5f9c}.lr150-category-report{border:1px solid #d7e4ef;border-radius:8px;background:#fff;padding:9px 10px;margin-top:8px;overflow:auto}.lr150-category-report table{width:100%;border-collapse:collapse;font-size:12px}.lr150-category-report th{background:#f3f8fd;color:#54708e;text-align:left;padding:6px;border-bottom:1px solid #d7e4ef}.lr150-category-report td{padding:7px 6px;border-bottom:1px solid #eef4f9;color:#22425f}.lr150-order-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:8px}.lr150-order-head b{display:block;color:#082d52;font-size:15px}.lr150-order-head small{display:block;color:#54708e;margin-top:2px}.lr150-order-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end}.lr150-collapse{display:inline-flex;align-items:center;gap:6px;border:1px solid #b9d1e8;background:#fff;color:#174a78;border-radius:999px;padding:7px 11px;font-size:12px;font-weight:900;cursor:pointer}.lr150-collapse i{font-style:normal;font-size:13px}.lr150-collapsed-note{border:1px dashed #b9d1e8;border-radius:8px;background:#f8fbff;color:#54708e;padding:12px;font-size:12px}.lr150-movement-items{min-width:1220px}.lr150-movement-items th:nth-child(1),.lr150-movement-items td:nth-child(1){width:280px}.lr150-movement-items th:nth-child(6),.lr150-movement-items td:nth-child(6),.lr150-movement-items th:nth-child(7),.lr150-movement-items td:nth-child(7),.lr150-movement-items th:nth-child(8),.lr150-movement-items td:nth-child(8),.lr150-movement-items th:nth-child(9),.lr150-movement-items td:nth-child(9){width:92px}.lr150-th-sort{width:100%;display:inline-flex;align-items:center;justify-content:space-between;gap:5px;border:0;background:transparent;color:#54708e;text-align:left;font:inherit;font-weight:900;cursor:pointer;padding:0}.lr150-th-sort i{font-style:normal;color:#3188cc;font-size:13px}.lr150-th-sort.active{color:#082d52}.lr150-order-items{min-width:1120px}.lr150-order-items th:nth-child(1),.lr150-order-items td:nth-child(1){width:300px}.lr150-order-items th:nth-child(2),.lr150-order-items td:nth-child(2){width:105px}.lr150-order-items th:nth-child(3),.lr150-order-items td:nth-child(3){width:105px}.lr150-order-items th:nth-child(4),.lr150-order-items td:nth-child(4){width:95px}.lr150-order-items th:nth-child(5),.lr150-order-items td:nth-child(5),.lr150-order-items th:nth-child(6),.lr150-order-items td:nth-child(6),.lr150-order-items th:nth-child(7),.lr150-order-items td:nth-child(7){width:90px}.lr150-order-items strong{color:#082d52}.lr150-order-qty{font-size:13px}.lr150-export{border:1px solid #3188cc;background:#3188cc;color:#fff;border-radius:999px;padding:7px 11px;font-weight:900;cursor:pointer}.lr150-export:disabled{opacity:.45;cursor:not-allowed}.lr150-multi{position:relative}.lr150-multi summary{list-style:none;width:100%;min-width:0;border:1px solid #b9d1e8;border-radius:999px;background:#fff;color:#082d52;padding:5px 7px;font-size:11px;font-weight:800;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.lr150-multi summary::-webkit-details-marker{display:none}.lr150-multi div{position:absolute;z-index:8;top:30px;left:0;min-width:170px;max-height:210px;overflow:auto;border:1px solid #b9d1e8;border-radius:8px;background:#fff;box-shadow:0 14px 32px rgba(8,45,82,.16);padding:6px}.lr150-multi label{display:flex;align-items:center;gap:6px;color:#082d52;font-size:11px;font-weight:800;padding:5px;border-radius:6px}.lr150-multi label:hover{background:#f3f8fd}.lr150-multi input{accent-color:#3188cc}.gao-menu-shell{position:relative!important;transition:width .2s ease,min-width .2s ease,max-width .2s ease}.gao-menu-toggle{position:absolute;top:18px;right:12px;z-index:9999;width:30px;height:30px;border-radius:9px;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.12);color:#fff;font-size:19px;font-weight:900;line-height:1;display:grid;place-items:center;cursor:pointer}.gao-menu-toggle:hover{background:rgba(255,255,255,.2)}body.gao-menu-collapsed .gao-menu-shell{width:82px!important;min-width:82px!important;max-width:82px!important;overflow:hidden!important}body.gao-menu-collapsed .gao-menu-shell .sidebar-label,body.gao-menu-collapsed .gao-menu-shell .sidebar-brand>span{opacity:0!important;pointer-events:none!important}body.gao-menu-collapsed .gao-menu-shell .gao-sidebar-logo{width:48px!important;object-position:left center}`;
css.textContent += `.lr150-dashboard{margin-top:8px}.lr150-dashboard-head{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;background:#eaf5ff;border:1px solid #c8e0f2;border-radius:8px;padding:13px 15px}.lr150-dashboard-head b{display:block;font-size:16px;color:#082d52}.lr150-dashboard-head small{display:block;color:#54708e;margin-top:3px}.lr150-dashboard-source{font-size:12px;color:#175887;background:#fff;border:1px solid #c8e0f2;border-radius:999px;padding:6px 9px}.lr150-dashboard-cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:9px 0}.lr150-dash-card{background:#fff;border:1px solid #d7e4ef;border-top:3px solid #3188cc;border-radius:8px;padding:11px}.lr150-dash-card:nth-child(1){border-top-color:#dc2626}.lr150-dash-card:nth-child(3){border-top-color:#e4b32e}.lr150-dash-card:nth-child(4){border-top-color:#2b9a67}.lr150-dash-card small,.lr150-dash-card span{display:block;color:#54708e;font-size:11px}.lr150-dash-card strong{display:block;color:#082d52;font-size:22px;margin:5px 0}.lr150-dash-card em{font-style:normal;font-size:11px;font-weight:500}.lr150-dash-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:8px 0}.lr150-dash-panel{background:#fff;border:1px solid #d7e4ef;border-radius:8px;padding:12px;min-width:0}.lr150-dash-title{display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:11px}.lr150-dash-title b{color:#082d52;font-size:13px}.lr150-dash-title small,.lr150-dash-title span{display:block;color:#54708e;font-size:11px;margin-top:3px}.lr150-dash-title button{border:0;background:transparent;color:#1167a6;font-weight:900;font-size:11px;cursor:pointer;white-space:nowrap}.lr150-crit-track{height:18px;border-radius:4px;background:#edf3f8;overflow:hidden;display:flex}.lr150-crit-track i{display:block;min-width:3px}.lr150-crit-legend{display:flex;gap:10px;flex-wrap:wrap;margin-top:10px;color:#54708e;font-size:11px}.lr150-crit-legend i{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:4px}.lr150-dash-note{font-size:11px;color:#54708e;line-height:1.45;margin:10px 0 0}.lr150-stock-lines{display:grid;gap:8px}.lr150-stock-lines span{display:grid;grid-template-columns:1fr auto;gap:4px;align-items:center}.lr150-stock-lines label{font-size:11px;color:#54708e}.lr150-stock-lines b{font-size:12px;color:#082d52}.lr150-stock-lines i{grid-column:1 / -1;height:7px;background:#edf3f8;border-radius:4px;overflow:hidden}.lr150-stock-lines i em{display:block;height:100%;background:#3188cc;border-radius:4px}.lr150-critical-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:5px;align-items:center;margin:8px 0}.lr150-critical-row b{display:block;color:#22425f;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.lr150-critical-row small{display:block;color:#7890a8;font-size:10px;margin-top:2px}.lr150-critical-row strong{color:#b91c1c;font-size:13px}.lr150-critical-row i{grid-column:1 / -1;height:6px;background:#fee2e2;border-radius:4px;overflow:hidden}.lr150-critical-row i em{display:block;height:100%;background:#dc2626;border-radius:4px}.lr150-flow{display:grid;grid-template-columns:1fr 1fr;gap:8px}.lr150-flow span{border:1px solid #e1ebf3;border-radius:7px;padding:10px;background:#fbfdff}.lr150-flow b,.lr150-flow strong,.lr150-flow small{display:block}.lr150-flow b{font-size:11px;color:#54708e}.lr150-flow strong{font-size:17px;color:#082d52;margin:5px 0}.lr150-flow small{font-size:10px;color:#7890a8}.lr150-dash-footer{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;color:#607d9b;font-size:10px;border-top:1px solid #d7e4ef;padding-top:8px;margin-top:8px}@media(max-width:850px){.lr150-dashboard-cards{grid-template-columns:1fr 1fr}.lr150-dash-grid{grid-template-columns:1fr}}@media(max-width:520px){.lr150-dashboard-cards{grid-template-columns:1fr}.lr150-flow{grid-template-columns:1fr}}`;
css.textContent += `.lr150-period-bar{display:flex;align-items:end;gap:8px;flex-wrap:wrap;border:1px solid #d7e4ef;border-radius:8px;background:#fff;padding:9px 10px;margin:8px 0}.lr150-period-bar label{display:grid;gap:4px;color:#54708e;font-size:10px;font-weight:900}.lr150-period-bar select{min-width:180px;border:1px solid #b9d1e8;border-radius:6px;background:#fff;color:#082d52;padding:7px 9px;font-size:12px}.lr150-period-bar span{color:#7890a8;font-size:11px;margin-bottom:8px}`;
css.textContent += `.lr150-danger{border:1px solid #e3a3a3;background:#fff7f7;color:#a32626;border-radius:6px;padding:7px 9px;font-size:11px;font-weight:900;cursor:pointer}.lr150-danger:hover{background:#fee2e2}`;
css.textContent += `.lr150-history-box{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;border:1px solid #d7e4ef;border-radius:8px;background:#fff;padding:10px;margin-top:8px}.lr150-history-box>div{grid-column:1/-1}.lr150-history-box b{display:block;color:#082d52;font-size:13px}.lr150-history-box>div small,.lr150-history-box p{color:#54708e;font-size:11px;margin:3px 0}.lr150-history-box>span{display:grid;gap:2px;border:1px solid #e1ebf3;border-radius:7px;background:#fbfdff;padding:7px}.lr150-history-box strong{color:#082d52;font-size:12px}.lr150-history-box span small{color:#54708e;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.lr150-history-box em{font-style:normal;color:#7890a8;font-size:10px}@media(max-width:850px){.lr150-history-box{grid-template-columns:1fr 1fr}}@media(max-width:520px){.lr150-history-box{grid-template-columns:1fr}}`;
css.textContent += '.lr150-return{margin:10px 0 14px}.lr150-return button{border:1px solid #416585;border-radius:8px;padding:8px 12px;background:#223b54;color:#eef5ff;font:inherit;font-weight:700;cursor:pointer}.lr150-return button:hover{border-color:#8ad3ff}.lr150-data-grid-tight .lr150-ideal-card{grid-column:2;background:#f5f9fd;border-color:#d7e4ef;color:#22425f}.lr150-dimension-nav{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}.lr150-dimension-nav button{border:1px solid #b9d1e8;background:#fff;color:#082d52;border-radius:8px;padding:10px 14px;font:inherit;font-size:13px;font-weight:800;cursor:pointer}.lr150-dimension-nav button.active{background:#3188cc;border-color:#3188cc;color:#fff}.lr150-dimension-nav button:focus-visible{outline:3px solid #91c4eb;outline-offset:2px}';
css.textContent += '.lr150-ideal-card{display:grid!important;grid-template-columns:auto 1fr;align-items:center;gap:4px;cursor:text}.lr150-ideal-card b{grid-column:1/-1}.lr150-ideal-input{width:58px;border:1px solid #8bb8d9;border-radius:5px;background:#fff;color:#082d52;padding:4px 5px;font:inherit;font-weight:900;text-align:center}.lr150-ideal-input:focus{outline:2px solid #3188cc;outline-offset:1px}.lr150-ideal-card em{font-style:normal;font-size:10px;color:#54708e}.lr150-pending-qty{background:#fff7ed;color:#9a3412}.lr150-pending-qty strong{color:#9a3412}.lr150-pending-qty small{color:#9a3412!important}';
css.textContent += '.lr150-movement-flags{display:flex;flex-wrap:wrap;gap:7px;margin:8px 0 6px}.lr150-movement-flags span{display:inline-flex;align-items:center;gap:5px;border:1px solid #d7e4ef;border-radius:999px;background:#fff;padding:6px 9px;color:#54708e;font-size:11px;font-weight:800}.lr150-movement-flags span.critical{color:#a32626;background:#fff3f3;border-color:#f1c4c4}.lr150-movement-flags i{display:inline-block;width:8px;height:8px;border-radius:50%;background:#3188cc}.lr150-movement-flags .critical i{background:#dc2626}.lr150-movement-status{display:inline-flex;align-items:center;gap:5px;border-radius:999px;padding:4px 6px;background:#fff3f3;color:#a32626;font-size:11px;font-weight:900;white-space:nowrap}.lr150-movement-status.return{background:#fff8df;color:#805600}.lr150-movement-status i{width:7px;height:7px;border-radius:50%;background:#dc2626}.lr150-movement-status.return i{background:#e4b32e}';
css.textContent += `.lr150-movement-nav{display:flex;flex-wrap:wrap;gap:10px;margin:0 0 18px}.lr150-movement-nav button{flex:1 1 220px;text-align:left;border:1px solid #b9d1e8;border-radius:8px;background:#fff;color:#174a78;padding:12px 14px;cursor:pointer;font:inherit}.lr150-movement-nav b,.lr150-movement-nav span,.lr150-movement-nav small{display:block}.lr150-movement-nav b{font-size:15px;margin-bottom:5px}.lr150-movement-nav span{font-size:13px}.lr150-movement-nav small{font-size:12px;margin-top:6px}.lr150-movement-nav button.active{background:#eaf5ff;border:2px solid #3188cc;padding:11px 13px}.lr150-movement-nav button:focus-visible{outline:3px solid #91c4eb;outline-offset:2px}.lr150-movement-rule{font-size:12px;color:#54708e;margin:8px 0 12px}.lr150-movement-items{min-width:1000px;table-layout:fixed}.lr150-movement-items th,.lr150-movement-items td{width:auto!important;text-align:center}.lr150-movement-items th:first-child,.lr150-movement-items td:first-child{width:270px!important;text-align:left}.lr150-movement-items small{display:block;color:#607d9b;font-size:11px;margin-top:4px}.lr150-movement-items .lr150-transfer-qty{background:#eaf5ff;color:#082d52}`;
css.textContent += '.gao-sidebar .gao-textile-subnav{display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:3px!important;width:auto!important;min-width:0!important;margin:0 0 10px 14px!important;padding:4px 0 4px 12px!important;border-left:1px solid rgba(255,255,255,.35)!important;background:transparent!important}.gao-sidebar .gao-textile-subnav button{display:block!important;min-width:0!important;width:100%!important;min-height:44px!important;border:0!important;border-radius:8px!important;background:transparent!important;color:#dceefa!important;text-align:left!important;white-space:normal!important;font-size:14px!important;line-height:1.4!important;padding:9px 10px!important;touch-action:manipulation!important}.gao-sidebar .gao-textile-subnav button:hover,.gao-sidebar .gao-textile-subnav button.active{background:#2f6f9e!important;color:#fff!important}';
css.textContent += `.lr150-table.lr150-client-map{min-width:1060px}.lr150-client-map td{vertical-align:top}.lr150-client-map td:first-child details{margin-top:7px}.lr150-client-map td:first-child ul{padding-left:15px}.lr150-client-map .lr150-data-grid span,.lr150-client-map .lr150-decision span{white-space:normal}.lr150-client-map .lr150-data-grid span small{margin:2px 0 0}.lr150-client-map .lr150-total-card{grid-column:auto}`;
css.textContent += `
.lr150-purchase-summary,.lr150-purchase-tools{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:12px 0}
.lr150-purchase-summary button{flex:1 1 155px;text-align:left;border:1px solid #b9d1e8;border-radius:8px;padding:10px;background:#fff;color:#082d52;cursor:pointer}
.lr150-purchase-summary button[aria-pressed=true]{background:#eaf5ff;border-color:#3188cc}
.lr150-purchase-summary span,.lr150-purchase-table small{display:block;margin-top:4px}
.lr150-purchase-tools{justify-content:space-between}
.lr150-purchase-table{min-width:760px}
.lr150-purchase-table td{vertical-align:top}
.lr150-purchase-decision{width:26%}
.lr150-purchase-table .lr150-exchanges[data-grade=red]{background:#fee9e7;color:#942b29}
.lr150-purchase-table .lr150-exchanges[data-grade=yellow]{background:#fff3d7;color:#745018}
.lr150-purchase-table .lr150-exchanges[data-grade=green]{background:#e1f3e9;color:#135e38}
.lr150-purchase-decision summary{color:#126292;cursor:pointer;margin:8px 0}
.lr150-purchase-decision [data-purchase-status]{display:block;padding:6px 8px;border-radius:6px;background:#eef4f9}
.lr150-purchase-decision [data-purchase-status=buy]{background:#e1f3e9;color:#135e38}
.lr150-purchase-decision [data-purchase-status=review],.lr150-purchase-decision [data-purchase-status=return]{background:#fff3d7;color:#745018}
@media(max-width:680px){
  .lr150-category-report .lr150-purchase-table{min-width:0;display:block}
  .lr150-purchase-table thead{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
  .lr150-purchase-table tbody,.lr150-purchase-table tr,.lr150-purchase-table td{display:block}
  .lr150-purchase-table tbody tr{margin-bottom:12px;border:1px solid #d7e4ef;border-radius:8px}
  .lr150-purchase-table .lr150-purchase-decision{width:auto}
  .lr150-purchase-table .lr150-data-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
}
`;
document.head.appendChild(css);
css.textContent+=`
.lr150-map-tools{display:flex;align-items:end;flex-wrap:wrap;gap:12px;padding:12px;margin:12px 0;background:#f3f8fd;border:1px solid #c7dced;border-radius:8px}
.lr150-map-tools>label,.lr150-map-tools form label{display:grid;gap:5px;font-weight:750;font-size:12px}
.lr150-map-tools select,.lr150-map-tools input[type=number]{border:1px solid #a9c8df;border-radius:6px;background:#fff;color:#082d52;padding:8px;font:inherit;box-sizing:border-box}
.lr150-map-tools select{min-width:175px;max-width:250px}.lr150-map-tools input[type=number]{width:96px}
.lr150-map-tools form,.lr150-map-pick{display:flex;align-items:end;gap:8px;flex-wrap:wrap;margin:0}
.lr150-map-pick{align-items:center;flex:1}.lr150-map-pick label{display:flex;align-items:center;gap:6px;min-height:36px;font-size:12px}
.lr150-map-tools button{border:1px solid #a9c8df;border-radius:6px;padding:9px;background:#fff;color:#164b73;font:inherit;font-weight:750;cursor:pointer}
.lr150-map-tools button[type=submit]{background:#3188cc;border-color:#3188cc;color:#fff}.lr150-map-tools button:disabled{opacity:.5;cursor:default}
.lr150-map-tools output{font-size:12px;color:#315675}.lr150-map-tools input[type=checkbox],.lr150-select-column input{width:18px;height:18px;accent-color:#3188cc}
.lr150-purchase-table .lr150-select-column{width:55px;text-align:center}.lr150-map-category{width:125px;overflow-wrap:anywhere}.lr150-map-category>span{display:inline-block;border:1px solid #c8deee;border-radius:6px;padding:5px 7px;background:#f0f7fc;font-size:11px;font-weight:750}
.lr150-map-piece{min-width:155px;width:180px}.lr150-purchase-table .lr150-data-grid span,.lr150-purchase-table .lr150-data-grid b{white-space:normal;overflow-wrap:normal}
@media(min-width:681px){.lr150-purchase-table{min-width:1350px}.lr150-purchase-table .lr150-data-grid:not(.lr150-data-grid-tight){grid-template-columns:repeat(4,minmax(95px,1fr))}.lr150-purchase-table .lr150-data-grid-tight{grid-template-columns:repeat(2,minmax(110px,1fr))}}
@media(max-width:680px){.lr150-map-piece,.lr150-map-category{min-width:0;width:auto}}
`;

let last = '';
(window.GAO_FORM_GUARD?.interval||setInterval)(() => {
  mountMenuToggle();
  if (location.pathname !== last) {
    last = location.pathname;
    setTimeout(mount, 250);
  } else if (route() && !document.querySelector('#gao-linen-risk-shell')) {
    mount();
  }
}, 700);

window.GAO_REFRESH_LINEN_SNAPSHOT = async () => { if (route()) { await load(true); render(); } };

let weeklyBusy = false;
let weeklyNotice = '';
const todayLocal = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
let weeklyDate = todayLocal();

async function weeklyFile(file) {
  if (!/\.xlsx?$/i.test(file.name)) return {rows:prepareWeeklyStock(parseDelimitedRows(await file.text())), sheet:'CSV RFID'};
  if (!window.XLSX) throw Error('Leitor de Excel indisponível.');
  const workbook = window.XLSX.read(await file.arrayBuffer(),{type:'array'});
  let validationError;
  for (const sheet of workbook.SheetNames) {
    try {
      return {rows:prepareWeeklyStock(window.XLSX.utils.sheet_to_json(workbook.Sheets[sheet],{defval:'',raw:true})),sheet};
    } catch (error) {
      validationError ??= error;
    }
  }
  throw validationError || Error('O arquivo não possui uma aba de estoque RFID.');
}

async function publishWeeklyStock(file, asOf) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf) || asOf>todayLocal()) throw Error('Informe a data da posição de estoque.');
  const {rows,sheet}=await weeklyFile(file);
  const context=await cloudContext();
  if (!context.canWrite) throw Error('Seu perfil não pode atualizar a posição de estoque.');
  const current=await loadSharedSnapshot(context);
  if (current?.as_of && asOf<current.as_of) throw Error('A data informada é anterior à posição publicada no portal.');
  const query=new URLSearchParams();
  if (current) {
    query.set('organization_id','eq.'+context.organizationId);
    query.set('updated_at','eq.'+current.updated_at);
  }
  const response=await fetch(SUPABASE_URL+'/rest/v1/'+LINEN_SNAPSHOT_TABLE+(current?'?'+query:''),{
    method:current?'PATCH':'POST',
    headers:{apikey:SUPABASE_KEY,Authorization:'Bearer '+context.token,'Content-Type':'application/json',Prefer:'return=representation'},
    body:JSON.stringify({organization_id:context.organizationId,rows,file_name:file.name,source_sheet:sheet,
      source_rule:'Posição semanal enviada por Necessidades',as_of:asOf,informed_at:asOf,updated_at:new Date().toISOString(),updated_by:context.userId})
  });
  const saved=await response.json().catch(()=>null);
  if (!response.ok) throw Error(saved?.message||'Não foi possível publicar a posição semanal.');
  if (!saved?.[0]) throw Error('Outra posição foi publicada enquanto você enviava o arquivo. Atualize e tente novamente.');
  rfidRevision++;
  state={...state,loaded:true,error:'',baseRows:saved[0].rows,asOf,informedAt:asOf,fileName:file.name,sourceSheet:sheet,
    sourceRule:'Posição semanal enviada por Necessidades',cloudUpdatedAt:saved[0].updated_at,needsCloudSync:false};
  recalculateIdealDecisions();
  saveCurrent();
  saveHistory();
  weeklyNotice=`Posição de ${dateBr(asOf)} publicada: ${br(rows.length)} peças cadastradas. Necessidades e Movimentações atualizadas.`;
  render();
  void fetchOnlineFaction();
}

function mountWeeklyUpload() {
  const toolbar=document.querySelector('.fw-buy-toolbar');
  if (!toolbar || !route() || toolbar.parentElement.querySelector('[data-lr-weekly]')) return;
  const form=document.createElement('form');
  form.className='fw-panel lr150-weekly-upload';
  form.dataset.lrWeekly='';
  form.innerHTML=`<strong>Posição semanal de estoque</strong><label>Data da posição <input name="asOf" type="date" required max="${todayLocal()}" value="${esc(weeklyDate)}"></label><label>Planilha RFID <input name="file" type="file" accept=".xlsx,.xls,.csv" required></label><button type="submit" ${weeklyBusy?'disabled':''}>${weeklyBusy?'Publicando…':'Publicar estoque semanal'}</button><span role="status">${esc(weeklyNotice)}</span>`;
  toolbar.before(form);
  form.elements.asOf.onchange=()=>{weeklyDate=form.elements.asOf.value;};
  form.onsubmit=async event=>{
    event.preventDefault();
    if (weeklyBusy || !form.elements.file.files[0]) return;
    weeklyBusy=true;
    const button=form.querySelector('button');
    const status=form.querySelector('[role=status]');
    button.disabled=true;button.textContent='Publicando…';status.textContent='';
    try {
      await publishWeeklyStock(form.elements.file.files[0],form.elements.asOf.value);
      form.reset();
    } catch (error) { weeklyNotice=error.message; }
    finally {
      weeklyBusy=false;
      const active=document.querySelector('[data-lr-weekly]');
      if (active) {
        active.querySelector('button').disabled=false;
        active.querySelector('button').textContent='Publicar estoque semanal';
        active.querySelector('[role=status]').textContent=weeklyNotice;
      }
    }
  };
}
new MutationObserver(mountWeeklyUpload).observe(document.getElementById('root'),{childList:true,subtree:true});
mountWeeklyUpload();

window.addEventListener('focus', async () => {
  if (!route() || !state.loaded || weeklyBusy || state.needsCloudSync) return;
  try {
    const latest=await loadSharedSnapshot(await cloudContext());
    if (!weeklyBusy && !state.needsCloudSync && latest?.updated_at && Date.parse(latest.updated_at)>(Date.parse(state.cloudUpdatedAt)||0)) {
      await load(true);
      render();
    }
  } catch {
    // Keep displaying the current position when the portal is offline.
  }
});
