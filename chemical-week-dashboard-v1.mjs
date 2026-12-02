import { costs, isoWeek, number } from './wash-recipe-rules.js?v=1';

const rest = 'https://fquzuxdqvhecijjuxbmg.supabase.co/rest/v1/';
const apiKey = 'sb_publishable_icrk6TaZexgiSIq63zX_ng_40JGaYlJ';
const brl = new Intl.NumberFormat('pt-BR', {style:'currency', currency:'BRL'});
const qty = new Intl.NumberFormat('pt-BR', {maximumFractionDigits:2});
const rate = new Intl.NumberFormat('pt-BR', {style:'currency', currency:'BRL', minimumFractionDigits:3, maximumFractionDigits:3});
const dash = '—';
const print = (formatter, value, unit = '') => value == null ? dash : formatter.format(value) + unit;
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const sum = values => values.length ? values.reduce((a,b) => a+b, 0) : null;
const completeSum = values => values.some(x => x == null) ? null : sum(values);
const weekKey = (year, week) => year + '-W' + String(week).padStart(2,'0');
const weekLabel = key => 'S' + key.slice(6) + '/' + key.slice(0,4);
const dateLabel = date => date.slice(0,10).split('-').reverse().join('/');
const dateToday = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());

// The CRM entries for these weeks are on a different scale from the preceding
// weeks. Keep the recorded figure auditable and omit it from cost/kg until verified.
const crmPending = new Map([
  ['2026-W44',103.106], ['2026-W45',107.472], ['2026-W46',106.190],
  ['2026-W47',104.489], ['2026-W48',104.975]
]);

function recordedCost(row) {
  const volume = number(row.consumption_liters);
  if (volume === 0) return 0;
  const cost = number(row.calculated_cost);
  if (cost > 0) return cost;
  const price = number(row.price_per_liter);
  return price > 0 && volume != null ? price * volume : null;
}

export function weeklyRows(archive, records) {
  const weeks = new Map(archive.map(row => {
    const key = weekKey(2026,row.week);
    return [key, {
      key, period:row.period, source:'Histórico GAO', products:[],
      liters:sum(Object.values(row.products ?? {}).map(number).filter(x => x != null).map(x => x/1000)),
      cost:number(row.costTotal) || null, weight:number(row.crm)
    }];
  }));
  for (const row of records) {
    const key = weekKey(row.week_year,row.week_number);
    if (weeks.get(key)?.iso && row.calendar_basis !== 'ISO') continue;
    const products = (row.chemical_consumptions ?? []).map(product => ({
      label:product.chemical_products?.name ?? 'Produto sem identificação',
      equipment:product.equipment === 'tunel' ? 'Túnel' : 'Extratora',
      liters:number(product.consumption_liters), cost:recordedCost(product)
    }));
    const weight = number(row.chemical_week_metrics?.[0]?.kg_crm ?? row.chemical_week_metrics?.kg_crm);
    const pending = crmPending.get(key) === weight;
    weeks.set(key, {
      key, period:dateLabel(row.sunday)+' a '+dateLabel(row.saturday),
      iso:row.calendar_basis === 'ISO', source:row.calendar_basis === 'ISO' ? 'Lançamento ISO' : 'Lançamento legado',
      liters:completeSum(products.map(p => p.liters)), cost:completeSum(products.map(p => p.cost)),
      weight:pending ? null : weight, pendingWeight:pending ? weight : null, products
    });
  }
  return [...weeks.values()].sort((a,b) => a.key.localeCompare(b.key));
}

export function recipeWeeks(records, program) {
  const groups = new Map();
  for (const row of records) {
    if (row.program !== program || !/^\d{4}-\d{2}-\d{2}$/.test(row.date)) continue;
    const key = isoWeek(row.date);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups].sort(([a],[b]) => a.localeCompare(b)).map(([key, rows]) => {
    const volume = unit => completeSum(rows.map(row => {
      const formulas = row.chemicalForecast ?? [];
      if (!formulas.length || formulas.some(x => !['kg','L'].includes(x.unit))) return null;
      const included = formulas.filter(formula => formula.unit === unit);
      return included.length ? completeSum(included.map(x => number(x.quantity))) : 0;
    }));
    const dates = rows.map(row => row.date).sort();
    return {
      key, period:dateLabel(dates[0])+(dates.length > 1 ? ' a '+dateLabel(dates.at(-1)) : ''),
      source:'Apontamentos de produção por receita', liters:volume('L'), kg:volume('kg'),
      cost:completeSum(rows.map(row => number(row.costChemical))),
      weight:completeSum(rows.map(row => number(row.weight))), products:[]
    };
  });
}

export function summary(rows) {
  const comparable = rows.filter(row => row.cost != null && row.weight > 0);
  const weight = sum(comparable.map(row => row.weight));
  return {
    liters:sum(rows.map(row => row.liters).filter(x => x != null)),
    kg:sum(rows.map(row => row.kg).filter(x => x != null)),
    cost:sum(rows.map(row => row.cost).filter(x => x != null)),
    weight:sum(rows.map(row => row.weight).filter(x => x != null)),
    rate:weight ? sum(comparable.map(row => row.cost))/weight : null,
    costWeeks:rows.filter(row => row.cost != null).length,
    weightWeeks:rows.filter(row => row.weight != null).length,
    volumeWeeks:rows.filter(row => row.liters != null).length,
    rateWeeks:comparable.length
  };
}

async function read(path, body) {
  const session = window.GAO_AUTH_SESSION || await window.GAO_AUTH_READY;
  if (!session?.access_token) throw Error('Sessão indisponível');
  const headers = {apikey:apiKey, Authorization:'Bearer '+session.access_token, 'Content-Type':'application/json'};
  const response = await fetch(rest+path, {
    headers, signal:AbortSignal.timeout(15000),
    ...(body && {method:'POST', body:JSON.stringify(body)})
  });
  if (!response.ok) throw Error('Dados indisponíveis');
  return response.json();
}

async function readWeeks() {
  const query = new URLSearchParams({
    select:'week_year,week_number,calendar_basis,sunday,saturday,organizations!inner(kind,active),chemical_week_metrics(kg_crm),chemical_consumptions(equipment,consumption_liters,price_per_liter,calculated_cost,chemical_products(name))',
    'organizations.kind':'eq.gao', 'organizations.active':'eq.true',
    deleted_at:'is.null', status:'eq.active', order:'sunday.asc,calendar_basis.asc'
  });
  return read('chemical_weeks?'+query);
}

async function readArchive() {
  const result = await fetch('/assets/chemicals-history-v71.json?v=2',{signal:AbortSignal.timeout(12000)});
  if (!result.ok) throw Error('Histórico indisponível');
  return (await result.json()).weeks;
}

const financial = unit => unit?.rights.some(right => ['quality.wash.finance','quality.wash.manage'].includes(right));
const latest = (items, kind) => [...new Map(items.filter(item => item.kind === kind).map(item => [item.item,item])).values()];
const card = (name, value, detail) => `<article class="gao-kpi"><small>${name}</small><strong>${value}</strong><span>${detail}</span></article>`;
const metricNames = {liters:'Consumo (L)',kg:'Consumo (kg)',cost:'Custo (R$)'};

function chart(rows, active, metric) {
  if (!rows.length) return '<p class="gao-muted">Sem lançamentos semanais neste recorte.</p>';
  const formatter = metric === 'cost' ? brl : qty;
  const unit = metric === 'cost' ? '' : metric === 'kg' ? ' kg' : ' L';
  const max = Math.max(1, ...rows.map(row => row[metric] ?? 0));
  return `<div class="cw-scroll"><div class="cw-chart" aria-label="${metricNames[metric]}" style="--weeks:${rows.length}">${rows.map(row => {
    const value = row[metric];
    const label = weekLabel(row.key);
    const description = label+' · '+row.period+' · '+(value == null ? 'Sem valor registrado' : print(formatter,value,unit));
    return `<button type="button" data-week="${row.key}" aria-pressed="${row.key === active}" aria-label="${esc(description)}" title="${esc(description)}">
      <span class="cw-value">${print(formatter,value)}</span>
      <span class="cw-track"><span class="cw-bar" style="--height:${value == null ? 0 : Math.max(1,100*value/max)}%"></span></span>
      <span>${label}</span></button>`;
  }).join('')}</div></div>`;
}

function details(row) {
  const show = (x, unit) => print(qty,x,unit);
  return `<div class="cw-detail"><h3>${weekLabel(row.key)} · ${esc(row.period)}</h3>
    <p class="gao-muted">${esc(row.source)}${row.pendingWeight == null ? '' : ' · CRM lançado como '+show(row.pendingWeight,' kg')+'. Unidade a conferir.'}</p>
    ${row.products.length ? `<details><summary>Conferir consumo e custo por produto</summary>
    <div class="cw-scroll"><table class="gao-table"><thead><tr><th>Produto</th><th>Equipamento</th><th>Consumo</th><th>Custo</th></tr></thead>
    <tbody>${row.products.map(p => `<tr><td>${esc(p.label)}</td><td>${p.equipment}</td><td>${show(p.liters,' L')}</td><td>${print(brl,p.cost)}</td></tr>`).join('')}</tbody></table></div></details>` : ''}</div>`;
}

async function mount(host) {
  host.dataset.mounted = 'true';
  const state = {weeks:[], units:[], items:[], unit:'', recipe:'', week:'', metric:'liters', range:'12'};
  let loadMessage = '';
  let recipeMessage = 'Carregando receitas…';

  function render() {
    const catalog = latest(state.items,'recipe');
    const selected = catalog.find(row => row.item === state.recipe);
    const canFinance = financial(state.units.find(unit => unit.id === state.unit));
    const prices = latest(state.items,'price').map(row => ({...row.payload, updatedAt:row.changedAt}));
    const nominal = row => canFinance ? costs(row.payload,prices,dateToday()) : null;
    const all = selected ? recipeWeeks(latest(state.items,'production').map(row => row.payload),selected.item) : state.weeks;
    const rows = state.range === '12' ? all.slice(-12) : all;
    const active = rows.find(row => row.key === state.week);
    const scope = active ? [active] : rows;
    const total = summary(scope);
    const nominalCost = selected && nominal(selected);
    const coverage = count => count < scope.length ? ` · ${count} de ${scope.length} semanas` : '';
    const cards = [
      card('Consumo '+(selected ? 'previsto' : 'registrado'),print(qty,total.liters,' L'),(selected ? 'Saneantes sólidos '+print(qty,total.kg,' kg') : 'Volume dos lançamentos')+coverage(total.volumeWeeks)),
      card(selected ? 'Custo químico previsto' : 'Custo químico registrado',print(brl,total.cost),(selected ? 'Dosagem × produção apontada' : 'Valor dos lançamentos com preço')+coverage(total.costWeeks)),
      card(selected ? 'Produção da receita' : 'Produção CRM validada para o cálculo',print(qty,total.weight,' kg'),(selected ? 'Peso apontado no programa' : 'Peso informado no CRM')+coverage(total.weightWeeks)),
      card(selected ? 'Custo previsto por kg' : 'Custo químico por kg',print(rate,total.rate,'/kg'),'Custo ÷ peso das mesmas semanas'+coverage(total.rateWeeks)),
      ...(selected ? [card('Custo padrão da receita',print(rate,nominalCost?.perKg,'/kg'),nominalCost?.perLoad == null ? 'Dosagens e preços vigentes' : print(brl,nominalCost.perLoad,'/carga'))] : [])
    ];
    host.innerHTML = `<h2>Consumo e custo de químicos por semana</h2>
      <div class="cw-controls"><label>Período <select data-range><option value="12">Últimas 12 semanas registradas</option><option value="all" ${state.range === 'all' ? 'selected' : ''}>Todo o histórico disponível</option></select></label>
      <label>Exibir <select data-metric>${Object.entries(metricNames).filter(([key]) => key !== 'kg' || selected).map(([key,label]) => `<option value="${key}" ${state.metric === key ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
      ${active ? '<button type="button" data-back="weeks">Voltar a todas as semanas</button>' : ''}
      ${selected ? '<button type="button" data-recipe="">Voltar ao geral</button>' : ''}</div>
      <h3 aria-live="polite">${selected ? esc(selected.payload.program+' · '+selected.payload.name) : 'Consumo geral'}${active ? ' · '+weekLabel(active.key) : ''}</h3>
      ${loadMessage && !selected ? `<p role="status">${loadMessage}</p>` : ''}
      <section class="gao-kpis cw-kpis" aria-label="Indicadores do recorte selecionado">${cards.join('')}</section>
      ${selected
        ? '<p class="gao-muted">O gráfico da receita usa o consumo e o custo químico previstos para a produção apontada. O custo padrão usa a ficha técnica e o preço vigente.</p>'
        : `<p class="gao-muted">Selecione uma semana para atualizar os cards. ${scope.some(row => row.pendingWeight != null) ? 'Pesos do CRM com unidade em conferência ficam fora do cálculo de custo/kg.' : ''}</p>`}
      ${chart(rows,state.week,state.metric)}
      ${active ? details(active) : ''}
      <div class="cw-recipes"><h3>Custo por receita de lavagem</h3>
      ${state.units.length > 1 ? `<label>Unidade <select data-unit>${state.units.map(unit => `<option value="${esc(unit.id)}" ${unit.id === state.unit ? 'selected' : ''}>${esc(unit.name)}</option>`).join('')}</select></label>` : ''}
      ${recipeMessage ? `<p role="status">${recipeMessage}</p>` : ''}
      ${catalog.length ? `<div class="cw-scroll"><table class="gao-table"><thead><tr><th>Receita</th><th>Custo padrão por kg</th><th>Custo padrão por carga</th></tr></thead>
      <tbody>${catalog.map(row => {
        const amount = nominal(row);
        return `<tr><th scope="row"><button type="button" data-recipe="${esc(row.item)}" aria-pressed="${state.recipe === row.item}">${esc(row.payload.program+' · '+row.payload.name)}</button></th>
        <td>${print(rate,amount?.perKg,'/kg')}</td><td>${print(brl,amount?.perLoad,'/carga')}</td></tr>`;
      }).join('')}</tbody></table></div>${canFinance ? '<p class="gao-muted">Valores em aberto indicam cadastro incompleto de dosagem, unidade ou preço vigente.</p>' : '<p class="gao-muted">Consulte o custo com um perfil autorizado a ver preços.</p>'}` : ''}
      </div>`;
  }

  async function loadUnit() {
    const current = state.unit;
    state.items = [];
    state.recipe = '';
    state.week = '';
    state.metric = 'liters';
    recipeMessage = 'Carregando receitas…';
    render();
    try {
      const result = await read('rpc/wash_read',{p_unit:current});
      if (state.unit !== current) return;
      state.items = result.items ?? [];
      recipeMessage = state.items.length ? '' : 'Nenhuma receita cadastrada para a unidade.';
    } catch {
      if (state.unit !== current) return;
      recipeMessage = 'Não foi possível consultar as receitas da unidade.';
    }
    render();
  }

  host.addEventListener('click', event => {
    const control = event.target.closest('button');
    if (!control) return;
    if ('recipe' in control.dataset) {
      state.recipe = control.dataset.recipe;
      state.week = '';
      state.metric = 'liters';
      render();
      host.querySelector('h3').setAttribute('tabindex','-1');
      host.querySelector('h3').focus();
    } else if (control.dataset.back || control.dataset.week) {
      const position = host.querySelector('.cw-scroll')?.scrollLeft ?? 0;
      state.week = control.dataset.week ?? '';
      render();
      const scroll = host.querySelector('.cw-scroll');
      if (scroll) scroll.scrollLeft = position;
      const next = state.week ? host.querySelector(`[data-week="${state.week}"]`) : host.querySelector('[data-metric]');
      next?.focus({preventScroll:true});
    }
  });

  host.addEventListener('change', event => {
    const target = event.target;
    if ('unit' in target.dataset) {
      state.unit = target.value;
      void loadUnit();
    } else if ('range' in target.dataset || 'metric' in target.dataset) {
      const filter = 'range' in target.dataset ? 'range' : 'metric';
      state[filter] = target.value;
      if (filter === 'range') state.week = '';
      render();
      host.querySelector(`[data-${filter}]`)?.focus({preventScroll:true});
    }
  });

  loadMessage = 'Carregando lançamentos semanais…';
  render();
  await Promise.all([
    Promise.allSettled([readArchive(),readWeeks()]).then(([archive,db]) => {
      state.weeks = weeklyRows(archive.value ?? [],db.value ?? []);
      loadMessage = db.status === 'rejected' ? 'Lançamentos do portal indisponíveis. Confira as semanas do histórico disponíveis abaixo.'
        : archive.status === 'rejected' ? 'O arquivo histórico de 2026 está indisponível.' : '';
      render();
    }),
    read('rpc/wash_units',{}).then(units => {
      state.units = units;
      state.unit = units[0]?.id ?? '';
      if (state.unit) return loadUnit();
      recipeMessage = 'Nenhuma unidade com acesso às receitas de lavagem.';
      render();
    }).catch(() => {
      recipeMessage = 'Consulta de receitas indisponível.';
      render();
    })
  ]);
}

if (typeof document !== 'undefined') {
  const start = () => {
    const host = document.getElementById('chemical-week-dashboard');
    if (host && !host.dataset.mounted) void mount(host);
  };
  new MutationObserver(start).observe(document.documentElement,{childList:true,subtree:true});
  start();
}
