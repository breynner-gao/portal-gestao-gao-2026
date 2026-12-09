import { exchangeReference } from './linen-risk-rules-v150.mjs?v=232';

const dedicated = new Set(['19', '60']);
const locations = {
  area: 'area_critica', market: 'mercado', quality: 'qualidade',
  finishing: 'desengoma_gao', rewash: 'relave_geral', depot: 'deposito_gao'
};
const sum = values => values.reduce((total, value) => total + value, 0);
export const isClientReport = rows => rows.some(row => 'cliente_id' in row || 'cliente_nome' in row);

export function normalizeClientReport(rows) {
  if (!rows.length) throw Error('O relatório está vazio.');
  const keys = new Set();
  const names = new Map();
  return rows.map((row, index) => {
    const read = key => {
      const value = row[key];
      const number = Number(String(value ?? '').trim().replace(',', '.'));
      if (String(value ?? '').trim() === '' || !Number.isFinite(number) || number < 0) {
        throw Error('Linha ' + (index + 2) + ': confira o valor de ' + key + '.');
      }
      return number;
    };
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
      stock: Object.fromEntries(Object.entries(locations).map(([name, column]) => [name, read(column)]))
    };
  });
}

export function dimensionByClient(rows, references = new Map()) {
  const products = new Map();
  for (const row of rows) {
    if (!products.has(row.product)) products.set(row.product, []);
    products.get(row.product).push(row);
  }
  const result = [];
  for (const [product, lines] of products) {
    const groups = new Map();
    for (const line of lines) {
      const group = dedicated.has(line.client) ? line.client : 'pool';
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push(line);
    }
    const first = lines[0];
    const consistent = lines.every(line => Object.keys(locations).every(key => line.stock[key] === first.stock[key]));
    const central = consistent ? sum(Object.values(first.stock)) : null;
    const pendingStock = !consistent || (groups.size > 1 && central > 0);
    for (const [group, groupLines] of groups) {
      const { name, category, clientName } = groupLines[0];
      const clientStock = sum(groupLines.map(line => line.atClient));
      const daily = sum(groupLines.map(line => line.daily));
      const stock = clientStock + (pendingStock ? 0 : central);
      const ideal = exchangeReference({ categoria: category }, references.get('ID:' + product));
      const target = daily > 0 ? Math.ceil(Number((ideal * daily).toFixed(8))) : null;
      const gap = target === null ? null : Math.max(0, target - stock);
      result.push({
        product, name, category, group, groupName: group === 'pool' ? 'GAO Pool' : clientName,
        clients: groupLines, daily, clientStock, stock, central, pendingStock, ideal, target, gap,
        exchanges: daily > 0 ? stock / daily : null, exclusive: groups.size === 1,
        depot: pendingStock ? 0 : first.stock.depot
      });
    }
  }
  return result.sort((a,b) => (b.gap ?? -1) - (a.gap ?? -1) || a.name.localeCompare(b.name, 'pt-BR'));
}

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = value => value === null ? '—' : Number(value).toLocaleString('pt-BR', { maximumFractionDigits: 2 });

export function clientDimensionTable(rows, group, search) {
  const visible = rows.filter(row => (group === 'pool' ? row.group === 'pool' : group === 'dedicated' ? row.group !== 'pool' : row.group === group)
    && (row.product + ' ' + row.name).toLocaleLowerCase('pt-BR').includes(search.trim().toLocaleLowerCase('pt-BR')));
  const pending = visible.filter(row => row.pendingStock);
  const confirmed = visible.filter(row => !row.pendingStock && row.gap !== null);
  return `<p role="status">${visible.length} itens · ${fmt(sum(confirmed.map(row => row.gap)))} pç de déficit físico apurado · ${pending.length} itens com saldo GAO a conferir</p>
    <div class="lr150-table-wrap"><table><thead><tr><th>Peça / cliente</th><th>Média diária</th><th>No cliente</th><th>Saldo GAO contado</th><th>Trocas atuais / meta</th><th>Meta em peças</th><th>Déficit físico*</th></tr></thead>
    <tbody>${visible.map(row => `<tr><td><strong>${esc(row.name)}</strong> · ${esc(row.product)}<br>${esc(row.groupName)}
    <details><summary>${row.clients.length} ${row.clients.length === 1 ? 'cliente na base' : 'clientes na base'}</summary>
    <ul>${row.clients.map(client => `<li>${esc(client.clientName)} · ${fmt(client.daily)} pç/dia · ${fmt(client.atClient)} pç em estoque</li>`).join('')}</ul></details></td>
    <td>${fmt(row.daily)}</td><td>${fmt(row.clientStock)}</td>
    <td>${row.pendingStock ? (row.central === null ? 'Saldo divergente no CSV' : fmt(row.central) + ' pç a alocar') : fmt(row.central)}</td>
    <td>${fmt(row.exchanges)} / <input class="lr150-ideal-input" type="number" min="0.1" max="99" step="0.1" aria-label="Meta de trocas de ${esc(row.name)}" value="${esc(row.ideal)}" data-produto-id="${esc(row.product)}" data-produto-nome="${esc(row.name)}" data-previous-value="${esc(row.ideal)}">${row.pendingStock && row.exchanges !== null ? ' (só no cliente)' : ''}</td>
    <td>${fmt(row.target)}</td><td>${row.gap === null ? 'Sem média diária' : row.pendingStock ? 'Até ' + fmt(row.gap) + ' pç · pendente' : '<strong>' + fmt(row.gap) + ' pç</strong>'}</td></tr>`).join('') || '<tr><td colspan="7">Nenhuma peça nesse filtro.</td></tr>'}</tbody></table></div>`;
}
