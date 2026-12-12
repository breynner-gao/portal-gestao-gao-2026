import { parseLinenNumber } from './linen-number-v1.mjs?v=3';
import { classifyRisk, exchangeReference } from './linen-risk-rules-v150.mjs?v=234';

const dedicated = new Set(['19', '60']);
const locations = {
  area: 'area_critica', market: 'mercado', quality: 'qualidade',
  finishing: 'desengoma_gao', rewash: 'relave_geral', depot: 'deposito_gao'
};
const stockCards = [
  ['area', 'Área crítica'], ['market', 'Mercado'], ['depot', 'Depósito GAO'],
  ['rewash', 'Relave'], ['quality', 'Qualidade'], ['finishing', 'Desengoma']
];
const sum = values => values.reduce((total, value) => total + value, 0);
export const isClientReport = rows => rows.some(row => 'cliente_id' in row || 'cliente_nome' in row);

export function normalizeClientReport(rows) {
  if (!rows.length) throw Error('O relatório está vazio.');
  const keys = new Set();
  const names = new Map();
  return rows.map((row, index) => {
    const read = key => {
      const value = row[key];
      const number = parseLinenNumber(value);
      if (String(value ?? '').trim() === '' || !Number.isFinite(number) || number < 0) {
        throw Error('Linha ' + (index + 2) + ': confira o valor de ' + key + '.');
      }
      return number;
    };
    const optional = key => String(row[key] ?? '').trim() === '' ? null : read(key);
    const client = String(row.cliente_id ?? '').trim();
    const clientName = String(row.cliente_nome ?? '').trim();
    const product = String(row.produto_id ?? '').trim();
    const name = String(row.produto_nome ?? '').trim();
    const key = JSON.stringify([client, product]);
    if (!/^\d+$/.test(client) || !/^\d+$/.test(product) || !clientName || !name || keys.has(key)) {
      throw Error('Linha ' + (index + 2) + ': cliente e referência são obrigatórios e a combinação deve ser única.');
    }
    if (names.has(client) && names.get(client) !== clientName) throw Error('Nome divergente para o cliente ' + client + '.');
    keys.add(key);
    names.set(client, clientName);
    return {
      client, clientName, product, name, category: String(row.categoria ?? ''),
      daily: read('media_diaria'), atClient: read('estoque_cliente'),
      shipment: optional('sugestao_envio'), clientIdeal: optional('estoque_ideal'),
      confirmedReturn: optional('recolhimento_confirmado'),
      sewing: String(row.costura ?? '').trim() === '' ? null : read('costura'),
      stock: Object.fromEntries(Object.entries(locations).map(([name, column]) => [name, read(column)]))
    };
  });
}

export function dimensionByClient(rows, references = new Map(), consolidated=false) {
  const products = new Map();
  for (const row of rows) {
    if (!products.has(row.product)) products.set(row.product, []);
    products.get(row.product).push(row);
  }
  const result = [];
  for (const [product, lines] of products) {
    const groups = new Map();
    for (const line of lines) {
      const group = !consolidated && dedicated.has(line.client) ? line.client : 'pool';
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push(line);
    }
    const first = lines[0];
    const stockAtLocations = Object.fromEntries(Object.keys(locations).map(key => [
      key, lines.every(line => line.stock[key] === first.stock[key]) ? first.stock[key] : null
    ]));
    const values = Object.values(stockAtLocations);
    const central = values.includes(null) ? null : sum(values);
    const sewing = lines.every(line => line.sewing === first.sewing) ? first.sewing ?? null : null;
    const pendingStock = central === null || (groups.size > 1 && central > 0);
    for (const [group, groupLines] of groups) {
      const { name, category, clientName } = groupLines[0];
      const clientStock = sum(groupLines.map(line => line.atClient));
      const daily = sum(groupLines.map(line => line.daily));
      const stock = clientStock + (pendingStock ? 0 : central);
      const ideal = exchangeReference({ categoria: category }, references.get('ID:' + product));
      const target = daily > 0 ? Math.ceil(Number((ideal * daily).toFixed(8))) : null;
      const gap = target === null ? null : Math.max(0, target - stock);
      const ratio = quantity => quantity !== null && daily > 0 ? quantity / daily : null;
      const exchanges = ratio(stock);
      result.push({
        product, name, category, group, groupName: group === 'pool' ? 'GAO Pool' : clientName,
        clients: groupLines, daily, clientStock, stock, central, pendingStock, ideal, target, gap,
        stockAtLocations, sewing, sharedStock: groups.size > 1,
        exchanges, exchangeClientArea: stockAtLocations.area === null ? null : ratio(clientStock + stockAtLocations.area),
        exchangeMarket: ratio(stockAtLocations.market),
        exchangeDepot: ratio(stockAtLocations.depot),
        risk: exchanges === null ? null : classifyRisk(Math.floor(exchanges)),
        exclusive: groups.size === 1,
        depot: pendingStock ? 0 : first.stock.depot
      });
    }
  }
  return result.sort((a,b) => (b.gap ?? -1) - (a.gap ?? -1) || a.name.localeCompare(b.name, 'pt-BR'));
}

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = value => value == null ? '—' : Number(value).toLocaleString('pt-BR', { maximumFractionDigits: 2 });

const pieces = value => value == null ? '—' : fmt(value) + ' pç';
const card = (label, value, note = '', style = '') => `<span class="${style}"><b>${label}</b>${value}${note ? `<small>${note}</small>` : ''}</span>`;

function orderDecision(row) {
  const label = 'Pedido após deduções';
  if (row.gap === null) return card(label, 'Sem média diária');
  if (row.netOrder != null || row.gap === 0) return card(label, pieces(row.netOrder ?? 0));
  if (row.inProgress == null) return card(label, 'Ordens a consultar');
  if (row.pendingStock && row.central === null) return card(label, 'Estoque divergente');
  const centralToAllocate = row.pendingStock ? row.central : 0;
  const bestCase = Math.max(0, row.gap - centralToAllocate - row.inProgress);
  if (bestCase === row.gap) return card(label, pieces(row.gap));
  return card(label, fmt(bestCase) + ' a ' + pieces(row.gap),
    'Estimativa · menor valor se todo o saldo a alocar e o programado forem desta carteira');
}

function clientDimensionRow(row) {
  const locationExchange = (label, ratio, location) => {
    const note = row.pendingStock && row.stockAtLocations[location] > 0 && ratio !== null ? 'Com saldo a alocar' : '';
    return card(label, fmt(ratio), note);
  };
  return `<tr${row.risk && !row.pendingStock ? ` class="lr150-row-${row.risk}"` : ''}>
    <td><strong>${esc(row.name)}</strong> · ${esc(row.product)}
      <small>${esc(row.groupName)} · ${esc(row.category)}</small>
      ${row.pendingStock ? '<span class="lr150-pill amarelo">Saldo a conferir</span>' : row.risk ? `<span class="lr150-pill ${row.risk}">${row.risk}</span>` : ''}
      <details><summary>${row.clients.length} ${row.clients.length === 1 ? 'cliente na base' : 'clientes na base'}</summary>
        <ul>${row.clients.map(client => `<li>${esc(client.clientName)} · ${fmt(client.daily)} pç/dia · ${pieces(client.atClient)} em estoque</li>`).join('')}</ul>
      </details>
    </td>
    <td><div class="lr150-data-grid">
      ${card('Cliente', pieces(row.clientStock))}
      ${stockCards.map(([key, label]) => {
        const quantity = row.stockAtLocations[key];
        const note = quantity === null ? 'Divergente' : (row.pendingStock && quantity > 0 ? 'A alocar' : '');
        return card(label, pieces(quantity), note);
      }).join('')}
      ${card('Costura', pieces(row.sewing), row.sharedStock && row.sewing > 0 ? 'Saldo geral · fora do total' : 'Fora do total', 'lr150-discard')}
      ${card('Total considerado', pieces(row.stock), row.pendingStock ? 'Só no cliente' : '', 'strong lr150-total-card')}
    </div>${row.pendingStock && row.central !== null ? `<small>Saldo GAO a alocar: ${pieces(row.central)}</small>` : ''}</td>
    <td><div class="lr150-data-grid lr150-data-grid-tight">
      ${locationExchange('Cliente + área crítica', row.exchangeClientArea, 'area')}
      ${locationExchange('Mercado', row.exchangeMarket, 'market')}
      ${locationExchange('Depósito GAO', row.exchangeDepot, 'depot')}
      ${card('Trocas atuais', fmt(row.exchanges), row.pendingStock && row.exchanges !== null ? 'Só no cliente' : '', 'strong lr150-total-card')}
      ${card('Média diária', `${fmt(row.daily)} pç/dia`)}
      <label class="lr150-ideal-card"><b>Ideal</b><input class="lr150-ideal-input" type="number" min="0.1" max="99" step="0.1"
        aria-label="Meta de trocas de ${esc(row.name)}" value="${esc(row.ideal)}" data-produto-id="${esc(row.product)}"
        data-produto-nome="${esc(row.name)}" data-previous-value="${esc(row.ideal)}"><em>trocas</em></label>
    </div></td>
    <td><div class="lr150-decision">
      ${card('Meta em peças', pieces(row.target))}
      ${card('Programado / em andamento', row.inProgress == null ? 'A consultar' : pieces(row.inProgress), row.inProgress > 0 && row.netOrder == null ? 'Total da referência · carteira a confirmar' : '')}
      <strong><b>Déficit físico</b>${row.gap === null ? 'Sem média diária' : row.pendingStock ? 'Até ' + pieces(row.gap) : pieces(row.gap)}</strong>
      ${orderDecision(row)}
    </div></td>
  </tr>`;
}

export function clientDimensionTable(rows, group, search) {
  const visible = rows.filter(row => (group === 'pool' ? row.group === 'pool' : group === 'dedicated' ? row.group !== 'pool' : row.group === group)
    && (row.product + ' ' + row.name).toLocaleLowerCase('pt-BR').includes(search.trim().toLocaleLowerCase('pt-BR')));
  const pending = visible.filter(row => row.pendingStock);
  const confirmed = visible.filter(row => !row.pendingStock && row.gap !== null);
  return `<p role="status">${visible.length} itens · ${fmt(sum(confirmed.map(row => row.gap)))} pç de déficit físico apurado · ${pending.length} itens com saldo GAO a conferir</p>
    <div class="lr150-table-wrap"><table class="lr150-table lr150-client-map">
      <thead><tr class="lr150-label-row"><th>Item / carteira</th><th>Estoques por local</th><th>Trocas</th><th>Decisão</th></tr></thead>
      <tbody>${visible.map(clientDimensionRow).join('') || '<tr><td colspan="4">Nenhuma peça nesse filtro.</td></tr>'}</tbody>
    </table></div>`;
}
