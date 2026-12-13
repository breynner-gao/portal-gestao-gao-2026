const sum = values => values.reduce((total,value)=>total+value,0);
const ceiling = value => Math.ceil(Number(value.toFixed(8)));

const review = (reason, details={})=>({...details,status:'review',reason,quantityToBuy:0});

export function consolidatedPurchase({daily,ideal,central,clients,programmed,reserve=2}, scenario='without'){
  if (!(daily>0)) return review('Sem média diária');
  if (!(ideal>0) || !(reserve>=0)) return review('Meta de trocas a conferir');
  if (!Number.isFinite(central) || central<0) return review('Estoque GAO incompleto ou divergente');
  if (!clients.length || clients.some(row=>[row.shipment,row.atClient].some(value=>!Number.isFinite(value) || value<0))) {
    return review('Falta estoque no cliente ou sugestão de envio');
  }
  const shipment=sum(clients.map(row=>row.shipment));
  const client=sum(clients.map(row=>row.atClient));
  const totalTarget=ceiling(daily*ideal), reserveTarget=ceiling(daily*reserve);
  const networkGap=Math.max(0,totalTarget-client-central);
  const initialBalance=central-shipment;
  const base={totalTarget,reserveTarget,networkGap,shipment,programmed};

  const hasClientTargets=clients.every(row=>Number.isFinite(row.clientIdeal) && row.clientIdeal>=0);
  const sources=hasClientTargets ? clients.map(row=>({
    clientId:row.client, clientName:row.clientName, atClient:row.atClient, clientIdeal:row.clientIdeal,
    excess:Math.max(0,Math.floor(row.atClient-row.clientIdeal)), confirmed:row.confirmedReturn??0
  })) : [];
  const validReturns=hasClientTargets && sources.every(row=>Number.isInteger(row.confirmed)
    && row.confirmed>=0 && row.confirmed<=row.excess);
  if (scenario==='with' && !validReturns) return review(hasClientTargets
    ? 'Recolhimento confirmado excede o saldo a recolher ou tem quantidade inválida'
    : 'Falta estoque ideal do cliente para apurar o excedente',base);

  const validProgrammed=Number.isFinite(programmed) && programmed>=0;
  const usefulReturn=Math.max(0,ceiling(reserveTarget-initialBalance-Math.max(networkGap,validProgrammed?programmed:0)));
  const pickList=[];
  let remaining=usefulReturn;
  if (scenario==='with') {
    const ordered=[...sources].sort((a,b)=>b.excess-a.excess || String(a.clientId).localeCompare(String(b.clientId)));
    for (const useConfirmed of [true,false]) {
      for (const row of ordered) {
        const quantity=Math.min(remaining,useConfirmed?row.confirmed:row.excess-row.confirmed);
        if (!quantity) continue;
        remaining-=quantity;
        pickList.push({...row,quantity,status:useConfirmed?'Confirmado, aguardando entrada':'A combinar'});
      }
    }
  }
  const collect=sum(pickList.map(row=>row.quantity));
  const potential=validReturns ? sum(sources.map(row=>row.excess)) : null;
  const returned=validReturns ? sum(sources.map(row=>row.confirmed)) : null;
  const balance=initialBalance+collect;
  const reserveGap=Math.max(0,reserveTarget-balance);
  const gross=Math.max(networkGap,reserveGap);
  const details={...base,gross,balance,reserveGap,potential,returned,collect,pickList};
  if (balance<0) return review('Saldo GAO insuficiente para os envios previstos',details);
  if (gross>0 && !validProgrammed) return review('Aguardando confirmação do programado',details);
  const quantityToBuy=Math.max(0,ceiling(gross-(programmed??0)));
  const status=quantityToBuy>0?'buy':collect>0?'return':'none';
  return {...details,status,quantityToBuy};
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

const labels={buy:'Comprar agora',review:'A conferir',return:'Só recolhimento',none:'Sem compra'};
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

export function purchaseResults(rows,filter,search,canEdit){
  const query=normalizeSearch(search);
  const priority=['buy','return','review','none'];
  const displayed=rows.filter(row=>(filter==='all'||row.purchase.status===filter)
    && normalizeSearch(row.product+' '+row.name).includes(query)).sort((a,b)=>
    priority.indexOf(a.purchase.status)-priority.indexOf(b.purchase.status)
    || (b.purchase.quantityToBuy??0)-(a.purchase.quantityToBuy??0)
    || a.name.localeCompare(b.name,'pt-BR'));
  if (!displayed.length) return '<p role="status">Nenhuma peça para este filtro.</p>';
  return `<div class="lr150-table-wrap"><table class="lr150-purchase-table">
    <thead><tr><th>Peça</th><th>Estoques por local</th><th>Trocas</th><th>Decisão</th></tr></thead>
    <tbody>${displayed.map(row=>{
      const p=row.purchase;
      const ratio=stock=>row.daily>0&&stock!=null ? format(stock/row.daily,2) : '—';
      const networkStock=row.central==null ? null : row.clientStock+row.central;
      const area=row.stockAtLocations.area;
      const exchanges=networkStock!=null&&row.daily>0 ? Math.floor(networkStock/row.daily) : null;
      const grade=exchanges===null?'unknown':exchanges>=8?'green':exchanges>=7?'yellow':'red';
      const decision=p.status==='buy' ? `Comprar ${pieces(p.quantityToBuy)}` : labels[p.status];
      return `<tr>
        <td><strong>${esc(row.name)}</strong><small>${esc(row.product)} · ${esc(row.category)}</small></td>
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
          ${p.collect>0&&p.status!=='review' ? `<small>Buscar ${pieces(p.collect)} nos clientes</small>` : ''}
          ${p.status==='review'&&p.gross>0 ? `<small>Falta em avaliação · ${pieces(p.gross)}</small>` : ''}
          ${p.reason ? `<small>${esc(p.reason)}</small>` : ''}
          <small>Em andamento · ${pieces(row.programmed)}</small>
          <details><summary>Conferir cálculo</summary><div class="lr150-data-grid lr150-data-grid-tight">
            ${cell('Meta total',pieces(p.totalTarget))}
            ${cell('Déficit total',pieces(p.networkGap))}
            ${cell('Estoque útil GAO',pieces(row.central))}
            ${cell('Envio sugerido',pieces(p.shipment))}
            ${cell('Aguardando entrada na GAO',pieces(p.returned))}
            ${cell('Excedente calculado nos clientes',pieces(p.potential))}
            ${cell('Recolhimento usado no cálculo',pieces(p.collect))}
            ${cell('GAO após movimentações',pieces(p.balance))}
            ${cell('Reserva GAO · 2 trocas',pieces(p.reserveTarget))}
            ${cell('Falta na reserva',pieces(p.reserveGap))}
            ${cell('Maior falta antes dos pedidos',pieces(p.gross))}
          </div></details>
          ${p.collect>0&&p.status!=='review' ? `<details><summary>Onde buscar</summary>
            <ul>${p.pickList.map(item=>`<li><strong>${esc(item.clientName||'Cliente a identificar')}</strong> · ${pieces(item.quantity)} · ${item.status}
              <small>Estoque da posição ${pieces(item.atClient)} · ideal no cliente ${pieces(item.clientIdeal)} · excedente ${pieces(item.excess)}</small></li>`).join('')}</ul>
            ${p.pickList.some(item=>!item.clientName) ? '<small>Use a posição detalhada por cliente para identificar os locais.</small>' : ''}
          </details>` : ''}
        </td></tr>`;
    }).join('')}</tbody></table></div>`;
}

export function purchaseSummary(rows,filter,scenario){
  return `<nav class="lr150-purchase-summary" aria-label="Filtrar decisão">
    ${(scenario==='with'?['buy','return','review','all']:['buy','review','all']).map(status=>{
      const selected=status==='all'?rows:rows.filter(row=>row.purchase.status===status);
      const units=selected.reduce((total,row)=>total+(status==='return'?row.purchase.collect:row.purchase.quantityToBuy),0);
      return `<button type="button" data-consolidated-filter="${status}" aria-pressed="${status===filter}">
        <strong>${status==='all'?'Todos os itens':labels[status]}</strong>
        <span>${format(selected.length)} referências${['buy','return'].includes(status)?' · '+pieces(units):''}</span>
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

export const scenarioNames={without:'Comprar sem recolher',with:'Comprar com recolhimento'};

export function purchaseCsv(rows,scenario='without'){
  return asCsv([
    ['Referência','Peça','Quantidade a comprar','Em andamento','Recolhimento necessário','Cenário'],
    ...rows.filter(row=>row.purchase.status==='buy').sort((a,b)=>b.purchase.quantityToBuy-a.purchase.quantityToBuy)
      .map(row=>[row.product,row.name,row.purchase.quantityToBuy,row.programmed,row.purchase.collect,scenarioNames[scenario]])
  ]);
}

export function collectionCsv(rows){
  return asCsv([
    ['Cliente','Referência','Peça','Quantidade a recolher','Situação'],
    ...rows.filter(row=>row.purchase.status!=='review').flatMap(row=>(row.purchase.pickList??[])
      .map(item=>[item.clientName||'Identificar cliente',row.product,row.name,item.quantity,item.status]))
  ]);
}
