import test from 'node:test';
import assert from 'node:assert/strict';
import { clientDimensionTable, dimensionByClient, normalizeClientReport } from '../linen-client-dimension-v1.mjs';

function record(id, product, daily, stock) {
  return {
    cliente_id: id, cliente_nome: id === '60' ? 'Einstein' : 'Cliente ' + id,
    produto_id: product, produto_nome: 'Lençol', categoria: 'Hotelaria',
    media_diaria: daily, estoque_cliente: stock, area_critica: 80,
    mercado: 20, deposito_gao: 50, relave_geral: 10, qualidade: 5,
    desengoma_gao: 5, costura: 100
  };
}

test('mostra estoque e trocas por local sem somar saldos repetidos e sem incluir costura', () => {
  const rows = dimensionByClient(normalizeClientReport([
    record('4', '123', 10, 20), record('5', '123', 20, 110)
  ]));
  assert.equal(rows.length, 1);
  const [row] = rows;
  assert.equal(row.stock, 300);
  assert.equal(row.sewing, 100);
  assert.equal(row.exchanges, 10);
  assert.equal(row.exchangeClientArea, 7);
  assert.equal(row.exchangeMarket, 20 / 30);
  assert.equal(row.exchangeDepot, 50 / 30);
  const html = clientDimensionTable(rows, 'pool', '123');
  for (const label of ['Área crítica', 'Mercado', 'Depósito GAO', 'Relave', 'Qualidade', 'Desengoma', 'Costura', 'Cliente + área crítica', 'Trocas atuais', 'Ideal']) {
    assert.ok(html.includes(label), label);
  }
  assert.match(html, /Costura<\/b>100 pç<small>Fora do total/);
});

test('mostra saldo por local como pendente quando pool e dedicado compartilham a referência', () => {
  const rows = dimensionByClient(normalizeClientReport([
    record('4', '123', 10, 20), record('60', '123', 20, 110)
  ]));
  const pool = rows.find(row => row.group === 'pool');
  assert.equal(pool.stockAtLocations.area, 80);
  assert.equal(pool.stock, 20);
  assert.equal(pool.exchanges, 2);
  assert.equal(pool.exchangeClientArea, 10);
  assert.equal(pool.exchangeDepot, 5);
  pool.inProgress = 120;
  const html = clientDimensionTable(rows, 'pool', '123');
  assert.match(html, /Programado \/ em andamento<\/b>120 pç<small>Total da referência · carteira a confirmar/);
  assert.match(html, /Cliente \+ área crítica<\/b>10<small>Com saldo a alocar/);
  assert.match(html, /Mercado<\/b>2<small>Com saldo a alocar/);
  assert.match(html, /Depósito GAO<\/b>5<small>Com saldo a alocar/);
  assert.match(html, /Área crítica<\/b>80 pç<small>A alocar/);
  assert.match(html, /Trocas atuais<\/b>2<small>Só no cliente/);
  const dedicatedHtml = clientDimensionTable(rows, '60', '123');
  assert.match(dedicatedHtml, /Einstein/);
  assert.doesNotMatch(dedicatedHtml, /Cliente 4/);
});

test('marca apenas o local divergente, preserva os valores apurados e indica costura indisponível', () => {
  const rows = dimensionByClient(normalizeClientReport([
    {...record('4', '123', 10, 20), costura: ''},
    {...record('5', '123', 20, 110), deposito_gao: 100, costura: ''}
  ]));
  const [row] = rows;
  assert.equal(row.sewing, null);
  assert.equal(row.central, null);
  assert.equal(row.stockAtLocations.depot, null);
  assert.equal(row.stockAtLocations.area, 80);
  const html = clientDimensionTable(rows, 'pool', '');
  assert.match(html, /Depósito GAO<\/b>—<small>Divergente/);
  assert.match(html, /Área crítica<\/b>80 pç/);
  assert.match(html, /Costura<\/b>—/);
});

test('mostra a faixa do pedido quando há programação e estoque sem carteira confirmada', () => {
  const row = {...dimensionByClient(normalizeClientReport([record('4', '2579', 10, 20)]))[0],
    gap: 15420, pendingStock: true, central: 11455, inProgress: 3120
  };
  const render = updates => clientDimensionTable([{...row, ...updates}], 'pool', '2579');
  assert.match(render({}), /Pedido após deduções<\/b>845 a 15\.420 pç/);
  assert.match(render({inProgress: null}), /Pedido após deduções<\/b>Ordens a consultar/);
  assert.match(render({central: null}), /Pedido após deduções<\/b>Estoque divergente/);
  assert.match(render({netOrder: 845}), /Pedido após deduções<\/b>845 pç/);
});
