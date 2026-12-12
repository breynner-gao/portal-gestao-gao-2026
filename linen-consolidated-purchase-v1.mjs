const sum = values => values.reduce((total,value)=>total+value,0);
const ceiling = value => Math.ceil(Number(value.toFixed(8)));

export function consolidatedPurchase({daily,ideal,central,clients,programmed,reserve=2}){
  const pending = reason=>({status:'review',reason,quantity:null,quantityToBuy:0});
  if (!(daily>0)) return pending('Sem média diária');
  if (!(ideal>0) || !(reserve>=0)) return pending('Meta de trocas a conferir');
  if (!Number.isFinite(central) || central<0) return pending('Estoque GAO incompleto ou divergente');
  if (!clients.length || clients.some(row=>[row.shipment,row.clientIdeal,row.atClient].some(value=>!Number.isFinite(value) || value<0))) {
    return pending('Falta estoque ideal do cliente ou sugestão de envio');
  }
  const shipment=sum(clients.map(row=>row.shipment));
  const excesses=clients.map(row=>Math.max(0,row.atClient-row.clientIdeal));
  if (clients.some((row,i)=>row.confirmedReturn!=null &&
    (!Number.isFinite(row.confirmedReturn) || row.confirmedReturn<0 || row.confirmedReturn>excesses[i]))) {
    return pending('Recolhimento confirmado excede o saldo a recolher');
  }
  const returned=sum(clients.map(row=>row.confirmedReturn??0));
  const potential=sum(clients.map((row,i)=>Math.max(0,excesses[i]-(row.confirmedReturn??0))));
  const client=sum(clients.map(row=>row.atClient));
  const totalTarget=ceiling(daily*ideal), reserveTarget=ceiling(daily*reserve);
  const networkGap=Math.max(0,totalTarget-client-central);
  const balance=central-shipment+returned;
  const reserveGap=Math.max(0,reserveTarget-balance);
  const gross=Math.max(networkGap,reserveGap);
  const net = quantity=>Math.max(0,ceiling(quantity-(programmed??0)));
  const quantity=net(gross);
  const withReturns=net(Math.max(networkGap,reserveGap-potential));
  const details={quantity,withReturns,programmed,gross,client,central,shipment,returned,potential,
    balance,totalTarget,reserveTarget,networkGap,reserveGap};
  if(balance<0) return {...details,status:'review',quantityToBuy:0,reason:'Saldo GAO insuficiente para os envios previstos'};
  if (!gross) return {...details,status:'none',quantityToBuy:0};
  if (!Number.isFinite(programmed) || programmed<0) return {...details,status:'review',quantityToBuy:0,
    reason:'Aguardando confirmação do programado'};
  if (!quantity) return {...details,status:'none',quantityToBuy:0};
  if (!withReturns) return {...details,status:'return',quantityToBuy:0,
    reason:'A compra pode zerar se o excedente voltar'};
  return {...details,status:'buy',quantityToBuy:withReturns};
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

const labels={buy:'Comprar agora',review:'A conferir',return:'Dependente de recolhimento',none:'Sem compra'};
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
      const additional=p.status==='buy'&&p.quantity>p.quantityToBuy
        ? ` · até mais ${pieces(p.quantity-p.quantityToBuy)} se o excedente não voltar` : '';
      const conditional=p.status==='return' ? `Até ${pieces(p.quantity)} se o excedente não voltar.` : '';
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
          ${additional||conditional ? `<small>${additional.replace(/^ · /,'')||conditional}</small>` : ''}
          ${p.status==='review'&&p.gross>0 ? `<small>Falta em avaliação · ${pieces(p.gross)}</small>` : ''}
          ${p.reason ? `<small>${esc(p.reason)}</small>` : ''}
          <small>Em andamento · ${pieces(row.programmed)}</small>
          <details><summary>Conferir cálculo</summary><div class="lr150-data-grid lr150-data-grid-tight">
            ${cell('Meta total',pieces(p.totalTarget))}
            ${cell('Déficit total',pieces(p.networkGap))}
            ${cell('Estoque útil GAO',pieces(row.central))}
            ${cell('Envio sugerido',pieces(p.shipment))}
            ${cell('Recolhimento confirmado',pieces(p.returned))}
            ${cell('Excedente a confirmar',pieces(p.potential))}
            ${cell('GAO após movimentações',pieces(p.balance))}
            ${cell('Reserva GAO · 2 trocas',pieces(p.reserveTarget))}
            ${cell('Falta na reserva',pieces(p.reserveGap))}
            ${cell('Maior falta antes dos pedidos',pieces(p.gross))}
          </div></details>
        </td></tr>`;
    }).join('')}</tbody></table></div>`;
}

export function purchaseSummary(rows,filter){
  return `<nav class="lr150-purchase-summary" aria-label="Filtrar decisão">
    ${['buy','review','return','all'].map(status=>{
      const selected=status==='all'?rows:rows.filter(row=>row.purchase.status===status);
      const units=selected.reduce((total,row)=>total+(row.purchase.quantityToBuy??0),0);
      return `<button type="button" data-consolidated-filter="${status}" aria-pressed="${status===filter}">
        <strong>${status==='all'?'Todos os itens':labels[status]}</strong>
        <span>${format(selected.length)} referências${status==='buy'?' · '+pieces(units):''}</span>
      </button>`;
    }).join('')}
  </nav>`;
}

export function purchaseCsv(rows){
  const quoted=value=>{
    const text=String(value??'');
    const safe=typeof value==='string' && /^\s*[=+@-]/.test(text) ? "'"+text : text;
    return '"'+safe.replaceAll('"','""')+'"';
  };
  return '\uFEFF'+[
    ['Referência','Peça','Quantidade a comprar','Em andamento','Adicional sem recolhimento'],
    ...rows.filter(row=>row.purchase.status==='buy').sort((a,b)=>b.purchase.quantityToBuy-a.purchase.quantityToBuy)
      .map(row=>[row.product,row.name,row.purchase.quantityToBuy,row.programmed,row.purchase.quantity-row.purchase.quantityToBuy])
  ].map(row=>row.map(quoted).join(';')).join('\r\n');
}
