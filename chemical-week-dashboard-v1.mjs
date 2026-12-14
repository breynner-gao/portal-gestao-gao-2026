import './chemical-cost-audit-v1.js?v=1';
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

// On these five launches both CRM and equipment weights are on the tonne scale.
// Match the original values so a subsequent correction in the source takes precedence.
const crmInTonnes = new Map([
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
      key, ...archiveDates(row.period), period:row.period, source:'Histórico GAO', products:[],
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
    const unresolvedWeight = row.calendar_basis === 'ISO' && key === '2026-W49' && weight === 94.112;
    const inTonnes = row.calendar_basis === 'ISO' && crmInTonnes.get(key) === weight;
    weeks.set(key, {
      key, start:row.sunday, end:row.saturday, period:dateLabel(row.sunday)+' a '+dateLabel(row.saturday),
      iso:row.calendar_basis === 'ISO', source:row.calendar_basis === 'ISO' ? 'Lançamento ISO' : 'Lançamento legado',
      liters:completeSum(products.map(p => p.liters)), cost:completeSum(products.map(p => p.cost)),
      weight:unresolvedWeight ? null : inTonnes ? Math.round(weight * 1000) : weight,
      originalWeight:weight, originalUnit:unresolvedWeight ? null : inTonnes ? 't' : 'kg',
      weightPending:unresolvedWeight ? '94,112 na fonte; unidade a conciliar' : null,
      sourceVersion:row.id ?? null, sourceTonnes:inTonnes ? weight : null, products
    });
  }
  const rows = [...weeks.values()];
  const isoRows = rows.filter(row => row.iso);
  return rows.filter(row => row.iso || !isoRows.some(iso =>
    row.start && row.end && row.start <= iso.end && row.end >= iso.start
  )).sort((a,b) => a.key.localeCompare(b.key));
}

const dayMs = 86400000;
const asDate = value => new Date(value+'T00:00:00Z');
const isoDate = value => new Date(value).toISOString().slice(0,10);
const addDays = (date, days) => isoDate(asDate(date).getTime()+days*dayMs);
const monthName = new Intl.DateTimeFormat('pt-BR',{month:'short',year:'numeric',timeZone:'UTC'});
const groupLabels = {month:'Mês',week:'Semana',day:'Dia'};
const labelOf = key => key.length === 7 && key.includes('W') === false
  ? monthName.format(asDate(key+'-01')) : key.includes('W') ? weekLabel(key) : dateLabel(key).slice(0,5);

function archiveDates(period) {
  const match = /^(\d{2})\/(\d{2}) a (\d{2})\/(\d{2})$/.exec(period);
  if (!match) return {};
  const [,first,firstMonth,last,lastMonth] = match;
  return {start:'2026-'+firstMonth+'-'+first,end:'2026-'+lastMonth+'-'+last};
}

export function datesInWeek(row) {
  const days = (asDate(row.end) - asDate(row.start))/dayMs + 1;
  return Array.from({length:Number.isInteger(days) && days > 0 && days <= 8 ? days : 0}, (_,index) => addDays(row.start,index));
}

function groupRows(rows, keyForRow) {
  const groups = new Map();
  for (const row of rows) {
    const key = keyForRow(row);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups].sort(([a],[b]) => a.localeCompare(b));
}

export function recipeDays(records, program) {
  const rows = records.filter(row => row.program === program && /^\d{4}-\d{2}-\d{2}$/.test(row.date));
  return groupRows(rows,row => row.date).map(([date, daily]) => {
    const volume = unit => completeSum(daily.map(row => {
      const formulas = row.chemicalForecast ?? [];
      if (!formulas.length || formulas.some(x => !['kg','L'].includes(x.unit))) return null;
      const included = formulas.filter(formula => formula.unit === unit);
      return included.length ? completeSum(included.map(x => number(x.quantity))) : 0;
    }));
    return {
      key:date, period:dateLabel(date), source:'Apontamentos de produção por receita',
      liters:volume('L'), kg:volume('kg'), cost:completeSum(daily.map(row => number(row.costChemical))),
      weight:completeSum(daily.map(row => number(row.weight))), products:[]
    };
  });
}

export function recipeWeeks(records, program) {
  return groupRows(recipeDays(records,program),row => isoWeek(row.key)).map(([key, days]) => {
    const first = days[0].key;
    const start = addDays(first,1 - (asDate(first).getUTCDay() || 7));
    const end = addDays(start,6);
    return {
      key,start,end,period:dateLabel(start)+' a '+dateLabel(end),
      source:'Apontamentos de produção por receita', products:[],
      ...Object.fromEntries(['liters','kg','cost','weight'].map(field => [field,completeSum(days.map(row => row[field]))]))
    };
  });
}

export function monthRows(weeks) {
  return groupRows(weeks,row => row.end?.slice(0,7)).map(([key, rows]) => ({
    key, period:labelOf(key), weeks:rows, ...summary(rows)
  }));
}

export function dayRows(week, recorded) {
  if (!week) return [];
  const byDate = new Map(recorded.map(row => [row.key,row]));
  return datesInWeek(week).map(date => byDate.get(date) ?? {
    key:date, period:dateLabel(date), source:'Sem lançamento diário', products:[]
  });
}

export function summary(rows) {
  const comparable = globalThis.GAOChemicalCost.summarize(rows);
  return {
    liters:sum(rows.map(row => row.liters).filter(x => x != null)),
    kg:sum(rows.map(row => row.kg).filter(x => x != null)),
    cost:sum(rows.map(row => row.cost).filter(x => x != null)),
    weight:sum(rows.map(row => row.weight).filter(x => x != null)),
    rate:comparable.rate, chemistryMemory:comparable,
    costWeeks:rows.filter(row => row.cost != null).length,
    weightWeeks:rows.filter(row => row.weight != null).length,
    volumeWeeks:rows.filter(row => row.liters != null).length,
    rateWeeks:comparable.eligible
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
    select:'id,week_year,week_number,calendar_basis,sunday,saturday,organizations!inner(kind,active),chemical_week_metrics(kg_crm),chemical_consumptions(equipment,consumption_liters,price_per_liter,calculated_cost,chemical_products(name))',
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

function chart(rows, active, metric, view) {
  if (!rows.length) return '<p class="gao-muted">Sem lançamentos neste recorte.</p>';
  const formatter = metric === 'cost' ? brl : qty;
  const unit = metric === 'cost' ? '' : metric === 'kg' ? ' kg' : ' L';
  const max = Math.max(1, ...rows.map(row => row[metric] ?? 0));
  const height = value => value == null ? 0 : Math.max(0,100*value/max);
  const links = rows.slice(1).map((row,index) => {
    const previous = rows[index][metric];
    const current = row[metric];
    if (previous == null || current == null) return '';
    return `<line x1="${index+.5}" y1="${100-height(previous)}" x2="${index+1.5}" y2="${100-height(current)}" vector-effect="non-scaling-stroke"/>`;
  }).join('');
  return `<div class="cw-scroll"><div class="cw-chart" aria-label="${metricNames[metric]} por ${groupLabels[view].toLowerCase()}" style="--weeks:${rows.length}">
  ${links ? `<svg class="cw-line" viewBox="0 0 ${rows.length} 100" preserveAspectRatio="none" aria-hidden="true">${links}</svg>` : ''}
  ${rows.map(row => {
    const value = row[metric];
    const label = labelOf(row.key);
    const days = view === 'week' ? datesInWeek(row).length : 0;
    const daysLabel = days ? days+' dias' : '';
    const description = [label,row.period,daysLabel].filter(Boolean).join(' · ')+' · '+(value == null ? 'Sem valor registrado' : print(formatter,value,unit));
    return `<button type="button" data-period="${row.key}" aria-pressed="${row.key === active}" aria-label="${esc(description)}" title="${esc(description)}">
      <span class="cw-value">${print(formatter,value)}</span>
      <span class="cw-track"><span class="cw-bar" style="--height:${height(value)}%"></span></span>
      <span>${label}${daysLabel ? `<small>${daysLabel}</small>` : ''}</span></button>`;
  }).join('')}</div></div>`;
}

function details(row) {
  const show = (x, unit) => print(qty,x,unit);
  return `<div class="cw-detail"><h3>${labelOf(row.key)} · ${esc(row.period)}</h3>
    <p class="gao-muted">${esc(row.source)}${row.weightPending ? ' · '+esc(row.weightPending) : ''}${row.sourceTonnes == null ? '' : ' · CRM: '+new Intl.NumberFormat('pt-BR',{maximumFractionDigits:3}).format(row.sourceTonnes)+' t × 1.000 = '+show(row.weight,' kg')+'. Conversão pela escala dos lançamentos.'}</p>
    ${row.products.length ? `<details><summary>Conferir consumo e custo por produto</summary>
    <div class="cw-scroll"><table class="gao-table"><thead><tr><th>Produto</th><th>Equipamento</th><th>Consumo</th><th>Custo</th></tr></thead>
    <tbody>${row.products.map(p => `<tr><td>${esc(p.label)}</td><td>${p.equipment}</td><td>${show(p.liters,' L')}</td><td>${print(brl,p.cost)}</td></tr>`).join('')}</tbody></table></div></details>` : ''}</div>`;
}

async function mount(host) {
  host.dataset.mounted = 'true';
  const state = {weeks:[], units:[], items:[], unit:'', recipe:'', view:'month', month:'', week:'', day:'', metric:'liters', range:'12'};
  let loadMessage = '';
  let recipeMessage = 'Carregando receitas…';

  function render() {
    const catalog = latest(state.items,'recipe');
    const selected = catalog.find(row => row.item === state.recipe);
    const canFinance = financial(state.units.find(unit => unit.id === state.unit));
    const prices = latest(state.items,'price').map(row => ({...row.payload, updatedAt:row.changedAt}));
    const nominal = row => canFinance ? costs(row.payload,prices,dateToday()) : null;
    const production = selected ? latest(state.items,'production').map(row => row.payload) : [];
    const all = selected ? recipeWeeks(production,selected.item) : state.weeks;
    const months = monthRows(all);
    const month = months.find(row => row.key === state.month);
    const weekPool = month?.weeks ?? all;
    const weeks = state.range === '12' && !month ? weekPool.slice(-12) : weekPool;
    const currentWeek = weeks.find(row => row.key === state.week);
    const dayWeek = currentWeek ?? weeks.at(-1);
    const rows = state.view === 'month' ? (state.range === '12' ? months.slice(-12) : months)
      : state.view === 'week' ? weeks : dayRows(dayWeek,selected ? recipeDays(production,selected.item) : []);
    const active = state.view === 'week' ? currentWeek : state.view === 'day' ? rows.find(row => row.key === state.day) : null;
    const scope = state.view === 'month' ? rows.flatMap(row => row.weeks) : active ? [active] : rows;
    const total = summary(scope);
    const nominalCost = selected && nominal(selected);
    const coverage = count => count < scope.length ? ` · ${count} de ${scope.length} ${state.view === 'day' ? 'dias' : 'semanas'}` : '';
    const cards = [
      card('Consumo '+(selected ? 'previsto' : 'registrado'),print(qty,total.liters,' L'),(selected ? 'Saneantes sólidos '+print(qty,total.kg,' kg') : 'Volume dos lançamentos')+coverage(total.volumeWeeks)),
      card(selected ? 'Custo químico previsto' : 'Custo químico registrado',print(brl,total.cost),(selected ? 'Dosagem × produção apontada' : 'Valor dos lançamentos com preço')+coverage(total.costWeeks)),
      card(selected ? 'Produção da receita' : 'Produção CRM',print(qty,total.weight,' kg'),(selected ? 'Peso apontado no programa' : 'Peso informado no CRM')+coverage(total.weightWeeks)),
      card(selected ? 'Custo previsto por kg' : 'Custo químico por kg',total.rate == null ? 'Não apurado' : qty.format(total.rate * 100)+' centavos/kg',
        'Custo ÷ peso dos mesmos períodos'+coverage(total.rateWeeks)+(selected ? '' : ' · Meta '+qty.format(GAOChemicalCost.target.reaisPerKg * 100)+' centavos/kg triado CRM')),
      ...(selected ? [card('Custo padrão da receita',print(rate,nominalCost?.perKg,'/kg'),nominalCost?.perLoad == null ? 'Dosagens e preços vigentes' : print(brl,nominalCost.perLoad,'/carga'))] : [])
    ];
    host.innerHTML = `<h2>Consumo e custo de químicos</h2>
      <div class="cw-controls">
      <label>Agrupar por <select data-view>${Object.entries(groupLabels).map(([key,label]) => `<option value="${key}" ${state.view === key ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
      ${state.view !== 'day' && !month ? `<label>Período <select data-range><option value="12">Últimos 12 ${state.view === 'month' ? 'meses' : 'períodos semanais'} registrados</option><option value="all" ${state.range === 'all' ? 'selected' : ''}>Todo o histórico disponível</option></select></label>` : ''}
      ${state.view === 'day' && weeks.length ? `<label>Semana <select data-day-week>${weeks.map(row => `<option value="${row.key}" ${row === dayWeek ? 'selected' : ''}>${weekLabel(row.key)} · ${datesInWeek(row).length} dias</option>`).join('')}</select></label>` : ''}
      <label>Exibir <select data-metric>${Object.entries(metricNames).filter(([key]) => key !== 'kg' || selected).map(([key,label]) => `<option value="${key}" ${state.metric === key ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
      ${state.view === 'day' ? '<button type="button" data-back="week">Voltar às semanas</button>' : ''}
      ${state.view === 'week' && month ? '<button type="button" data-back="month">Voltar aos meses</button>' : ''}
      ${state.view === 'week' && active ? '<button type="button" data-back="clear">Limpar semana selecionada</button><button type="button" data-back="day">Ver dias da semana</button>' : ''}
      ${selected ? '<button type="button" data-recipe="">Voltar ao geral</button>' : ''}</div>
      <h3 aria-live="polite">${selected ? esc(selected.payload.program+' · '+selected.payload.name) : 'Consumo geral'}${month ? ' · '+labelOf(month.key) : ''}${state.view === 'day' && dayWeek ? ' · '+weekLabel(dayWeek.key) : ''}${active ? ' · '+labelOf(active.key) : ''}</h3>
      ${loadMessage && !selected ? `<p role="status">${loadMessage}</p>` : ''}
      <section class="gao-kpis cw-kpis" aria-label="Indicadores do recorte selecionado">${cards.join('')}</section>
      <p class="gao-muted">${state.view === 'month' ? 'Cada lançamento semanal entra no mês em que a semana termina. Selecione um mês para abrir suas semanas.' : ''}
      ${state.view === 'week' ? 'Selecione uma semana para atualizar os cards e abrir os dias.' : ''}
      ${state.view === 'day' && !selected && dayWeek ? 'O consumo e o custo geral têm lançamento semanal. Os dias sem medição aparecem em branco.' : ''}
      ${selected ? 'Consumo e custo químico previstos a partir da produção apontada por receita.' : ''}
      ${scope.some(row => row.sourceTonnes != null) ? 'O CRM das semanas 44 a 48 de 2026 usa a conversão de toneladas para kg no cálculo.' : ''}
      ${scope.some(row => row.weightPending) ? 'ISO 49: unidade do apontamento em conciliação. Essa semana fica fora do custo por kg.' : ''}
      Semanas ISO prevalecem sobre lançamentos legados com datas sobrepostas. Mês considera o fim da semana.</p>
      ${chart(rows,active?.key,state.metric,state.view)}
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
    state.month = '';
    state.week = '';
    state.day = '';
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
      state.month = '';
      state.week = '';
      state.day = '';
      state.metric = 'liters';
      render();
      host.querySelector('h3').setAttribute('tabindex','-1');
      host.querySelector('h3').focus();
    } else if (control.dataset.back || control.dataset.period) {
      const previousView = state.view;
      const position = host.querySelector('.cw-scroll')?.scrollLeft ?? 0;
      const key = control.dataset.period;
      const back = control.dataset.back;
      if (key && state.view === 'month') {
        Object.assign(state,{view:'week',month:key,week:'',day:''});
      } else if (key) {
        state[state.view] = key;
      } else if (back === 'clear') {
        state.week = '';
      } else {
        state.view = back;
        state.day = '';
        if (back === 'month') Object.assign(state,{month:'',week:''});
      }
      render();
      if (previousView === state.view) {
        const scroll = host.querySelector('.cw-scroll');
        if (scroll) scroll.scrollLeft = position;
      }
      (key && previousView === state.view ? host.querySelector(`[data-period="${key}"]`) :
        host.querySelector('[data-view]'))?.focus({preventScroll:true});
    }
  });

  host.addEventListener('change', event => {
    const target = event.target;
    if ('unit' in target.dataset) {
      state.unit = target.value;
      void loadUnit();
      return;
    }
    const field = Object.keys(target.dataset)[0];
    if (field === 'dayWeek') Object.assign(state,{week:target.value,day:''});
    else if (field === 'view' || field === 'range' || field === 'metric') {
      state[field] = target.value;
      if (field === 'view' || field === 'range') Object.assign(state,{month:'',week:'',day:''});
    } else return;
    render();
    host.querySelector(field === 'dayWeek' ? '[data-day-week]' : `[data-${field}]`)?.focus({preventScroll:true});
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
