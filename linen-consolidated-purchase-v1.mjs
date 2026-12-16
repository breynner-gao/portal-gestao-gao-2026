const sum = values => values.reduce((total,value)=>total+value,0);
const ceiling = value => Math.ceil(Number(value.toFixed(8)));

const review = (reason, details={})=>({...details,status:'review',reason,quantityToBuy:0});

const validStock = value => Number.isFinite(value) && value>=0;

export function consolidatedPurchase({daily,ideal,central,clients,programmed,reserve=2}, scenario='position'){
  if (!(daily>0)) return review('Sem média diária');
  if (!(ideal>0) || !(reserve>=0)) return review('Meta de trocas a conferir');
  if (!validStock(central)) return review('Estoque GAO incompleto ou divergente');
  if (!clients.length || clients.some(row=>!validStock(row.atClient))) return review('Falta estoque nos clientes');

  const clientStock=sum(clients.map(row=>row.atClient));
  const totalTarget=ceiling(daily*ideal), reserveTarget=ceiling(daily*reserve);
  const networkGap=Math.max(0,totalTarget-clientStock-central);
  const base={scenario,totalTarget,reserveTarget,networkGap};
  const projected=scenario==='projection';
  if (projected && clients.some(row=>!validStock(row.shipment))) {
    return review('Falta o total de envios previstos',base);
  }
  if (projected && clients.some(row=>!validStock(row.confirmedReturn??0))) {
    return review('Recolhimento informado inválido',base);
  }
  const shipment=projected ? sum(clients.map(row=>row.shipment)) : null;
  const returned=projected ? sum(clients.map(row=>row.confirmedReturn??0)) : null;
  if (returned>clientStock) return review('Recolhimento supera o estoque nos clientes',base);
  const balance=central-(shipment??0)+(returned??0);
  const reserveGap=Math.max(0,reserveTarget-balance);
  const gross=Math.max(networkGap,reserveGap);
  const details={...base,gross,balance,reserveGap,shipment,returned};
  if (gross>0 && !validStock(programmed)) return review('Aguardando confirmação do programado',details);
  const quantityToBuy=Math.max(0,ceiling(gross-(programmed??0)));
  return {...details,status:quantityToBuy>0?'buy':'none',quantityToBuy};
}

export function aggregatePurchaseRow(row) {
  const stockAtLocations={area:row.areaCritica,market:row.mercado,depot:row.deposito,
    rewash:row.relave,quality:row.qualidade,finishing:row.desengoma};
  const values=Object.values(stockAtLocations);
  const central=row.estoqueProjecaoCompleto && values.every(value=>Number.isFinite(value) && value>=0)
    ? sum(values) : null;
  return {product:String(row.produtoId),name:row.produtoNome,category:row.categoria,daily:row.mediaDiaria,
    ideal:row.trocaReferencia,clientStock:row.estoqueCliente,stockAtLocations,central,sewing:row.costura,
    clients:[{atClient:row.estoqueCliente,clientIdeal:row.estoqueIdealProjecao,
      shipment:row.sugestaoEnvioProjecao,confirmedReturn:row.recolhimentoConfirmado}]};
}

const labels={buy:'Comprar agora',review:'A conferir',none:'Sem compra'};
const stockLabels={area:'Área crítica',market:'Mercado',depot:'Depósito GAO',
  rewash:'Relave',quality:'Qualidade',finishing:'Desengoma'};
const esc=value=>String(value??'').replace(/[&<>"']/g,character=>({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
})[character]);
const format=(value,digits=0)=>Number.isFinite(value)
  ? value.toLocaleString('pt-BR',{maximumFractionDigits:digits}) : '—';
const pieces=value=>Number.isFinite(value) ? format(value)+' pç' : '—';
const cell=(label,value)=>`<span><b>${label}</b>${value}</span>`;
const normalizeSearch=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();

export const purchaseCategory=row=>String(row.category??'').trim()||'Sem categoria';
export const purchaseCategories=rows=>[...new Set(rows.map(purchaseCategory))].sort((a,b)=>a.localeCompare(b,'pt-BR'));

export function filteredPurchaseRows(rows,filter='all',search='',category=''){
  const query=normalizeSearch(search);
  const priority=['buy','review','none'];
  return rows.filter(row=>(!category||purchaseCategory(row)===category)&&(filter==='all'||row.purchase.status===filter)
    && normalizeSearch(row.product+' '+row.name).includes(query)).sort((a,b)=>
    priority.indexOf(a.purchase.status)-priority.indexOf(b.purchase.status)
    || (b.purchase.quantityToBuy??0)-(a.purchase.quantityToBuy??0)
    || a.name.localeCompare(b.name,'pt-BR'));
}

export function purchaseResults(rows,filter,search,canEdit,{category='',selected=new Set(),busy=false}={}){
  const displayed=filteredPurchaseRows(rows,filter,search,category);
  if (!displayed.length) return '<p role="status">Nenhuma peça para este filtro.</p>';
  return `<div class="lr150-table-wrap"><table class="lr150-purchase-table">
    <thead><tr>${canEdit?'<th class="lr150-select-column" scope="col">Selecionar</th>':''}<th scope="col">Peça</th><th scope="col">Categoria</th><th scope="col">Estoques por local</th><th scope="col">Trocas</th><th scope="col">Decisão</th></tr></thead>
    <tbody>${displayed.map(row=>{
      const p=row.purchase;
      const ratio=stock=>row.daily>0&&stock!=null ? format(stock/row.daily,2) : '—';
      const networkStock=row.central==null ? null : row.clientStock+row.central;
      const area=row.stockAtLocations.area;
      const exchanges=networkStock!=null&&row.daily>0 ? Math.floor(networkStock/row.daily) : null;
      const grade=exchanges===null?'unknown':exchanges>=8?'green':exchanges>=7?'yellow':'red';
      const decision=p.status==='buy'
        ? `${p.scenario==='projection'?'Compra projetada':'Comprar'} ${pieces(p.quantityToBuy)}` : labels[p.status];
      return `<tr>
        ${canEdit?`<td class="lr150-select-column"><input type="checkbox" data-linen-map-select="${esc(row.product)}" aria-label="Selecionar ${esc(row.name)} (${esc(row.product)})" ${selected.has(String(row.product))?'checked':''} ${busy?'disabled':''}></td>`:''}
        <td class="lr150-map-piece"><strong>${esc(row.name)}</strong><small>${esc(row.product)}</small></td>
        <td class="lr150-map-category"><span>${esc(purchaseCategory(row))}</span></td>
        <td><div class="lr150-data-grid">
          ${cell('Cliente',pieces(row.clientStock))}
          ${Object.entries(stockLabels).map(([key,label])=>cell(label,pieces(row.stockAtLocations[key]))).join('')}
          ${cell('Costura · fora do total',pieces(row.sewing))}
          ${cell('Total útil',pieces(networkStock))}
        </div></td>
        <td><div class="lr150-data-grid lr150-data-grid-tight">
          ${cell('Cliente + área crítica',ratio(area==null?null:row.clientStock+area))}
          ${cell('Mercado',ratio(row.stockAtLocations.market))}
          ${cell('Depósito GAO',ratio(row.stockAtLocations.depot))}
          <span class="lr150-exchanges" data-grade="${grade}"><b>Trocas atuais</b>${ratio(networkStock)}</span>
          ${cell('Média diária',row.daily>0?format(row.daily,2)+' pç/dia':'—')}
          ${canEdit ? `<label class="lr150-ideal-card"><b>Meta da peça</b><input class="lr150-ideal-input" type="number" min="0.1" max="99" step="0.1"
            value="${esc(row.ideal)}" data-produto-id="${esc(row.product)}" data-produto-nome="${esc(row.name)}"
            data-previous-value="${esc(row.ideal)}" aria-label="Meta de trocas de ${esc(row.name)}"></label>` : cell('Meta da peça',format(row.ideal,2))}
        </div></td>
        <td class="lr150-purchase-decision">
          <strong data-purchase-status="${p.status}">${decision}</strong>
          ${p.status==='review'&&p.gross>0 ? `<small>Falta em avaliação · ${pieces(p.gross)}</small>` : ''}
          ${p.reason ? `<small>${esc(p.reason)}</small>` : ''}
          <small>Peças comprometidas · ${pieces(row.programmed)}</small>
          ${row.dispatchSummary ? `<small>Facção via Mapa · ${pieces(row.dispatchSummary.waiting??0)} em aceite/ajuste ·
            ${pieces(row.dispatchSummary.accepted??0)} aceitas a entregar · ${pieces(row.dispatchSummary.delivered)} entregues no histórico</small>` : ''}
          ${row.canDispatch&&p.status==='buy' ? `<button type="button" data-faction-new-dispatch="${esc(row.product)}">Enviar à facção</button>` : ''}
          <details><summary>Conferir cálculo</summary><div class="lr150-data-grid lr150-data-grid-tight">
            ${cell('Meta total',pieces(p.totalTarget))}
            ${cell('Déficit total',pieces(p.networkGap))}
            ${cell('Estoque útil GAO',pieces(row.central))}
            ${p.scenario==='projection' ? `${cell('Total de envios previstos',pieces(p.shipment))}
              ${cell('Recolhimentos a receber',pieces(p.returned))}
              ${cell('GAO após movimentações',pieces(p.balance))}` : ''}
            ${cell('Reserva GAO · 2 trocas',pieces(p.reserveTarget))}
            ${cell('Falta na reserva',pieces(p.reserveGap))}
            ${cell('Maior falta antes dos pedidos',pieces(p.gross))}
          </div></details>
        </td></tr>`;
    }).join('')}</tbody></table></div>`;
}

export function purchaseSummary(rows,filter,scenario){
  return `<nav class="lr150-purchase-summary" aria-label="Filtrar decisão">
    ${['buy','review','all'].map(status=>{
      const selected=status==='all'?rows:rows.filter(row=>row.purchase.status===status);
      const units=selected.reduce((total,row)=>total+row.purchase.quantityToBuy,0);
      return `<button type="button" data-consolidated-filter="${status}" aria-pressed="${status===filter}">
        <strong>${status==='all'?'Todos os itens':status==='buy'&&scenario==='projection'?'Compra projetada':labels[status]}</strong>
        <span>${format(selected.length)} referências${status==='buy'?' · '+pieces(units):''}</span>
      </button>`;
    }).join('')}
  </nav>`;
}

function asCsv(rows){
  const quoted=value=>{
    const text=String(value??'');
    const safe=typeof value==='string' && /^\s*[=+@-]/.test(text) ? "'"+text : text;
    return '"'+safe.replaceAll('"','""')+'"';
  };
  return '\uFEFF'+rows.map(row=>row.map(quoted).join(';')).join('\r\n');
}

export const scenarioNames={position:'Compra pela posição atual',projection:'Projeção com movimentações'};

export function purchaseCsv(rows,scenario='position'){
  const projected=scenario==='projection';
  return asCsv([
    ['Referência','Peça',projected?'Quantidade projetada':'Quantidade a comprar','Em andamento','Envios previstos','Recolhimentos a receber','Visão'],
    ...rows.filter(row=>row.purchase.status==='buy').sort((a,b)=>b.purchase.quantityToBuy-a.purchase.quantityToBuy)
      .map(row=>[row.product,row.name,row.purchase.quantityToBuy,row.programmed,row.purchase.shipment,row.purchase.returned,scenarioNames[scenario]])
  ]);
}
