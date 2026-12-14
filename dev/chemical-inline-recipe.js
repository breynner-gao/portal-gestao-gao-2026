// Uses the same historical periods and denominators as the comparison row.
function inlineRecipeTable(headers, rows) {
  if (!rows.length) return '<p>Sem dados para esta receita no recorte.</p>';
  return '<div class="inline-recipe-scroll"><table><thead><tr>' +
    headers.map(column => '<th scope="col">' + esc(column) + '</th>').join('') + '</tr></thead><tbody>' +
    rows.map(row => '<tr>' + row.map((value, index) => '<td data-label="' +
      esc(headers[index]) + '">' + esc(value) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
}

function inlineRecipeProducts(entry) {
  const products = new Map();
  const add = (channel, label, price, ml, cost) => {
    const key = JSON.stringify([channel, label, price]);
    const row = products.get(key) ?? { channel, label, price, ml: 0, cost: 0 };
    row.ml += ml;
    row.cost += cost;
    products.set(key, row);
  };
  if (entry.source === 't') {
    for (const estimate of estimates(entry.ws, entry.name)) {
      for (const product of costReference([estimate.semana_inicio])) {
        add(product.canal, product.produto, product.preco_referencia_R_L,
          product.litros_arredondados * estimate.participacao_peso * 1000,
          product.custo_calculado_referencia * estimate.participacao_peso);
      }
    }
  } else {
    for (const dose of DATA.doses) {
      if (dose.receita !== entry.name || !entry.ws.includes(dose.semana_inicio)) continue;
      add(dose.canal, dose.rotulo_vision_atual, dose.preco_litro_cenario, dose.volume_ml, dose.custo_simulado);
    }
  }
  return [...products.values()].sort((a, b) => Number(a.channel) - Number(b.channel));
}

function inlineRecipeFormula(entry, panel, selectedFormula) {
  const name = cfNorm(entry.name);
  const formulas = selectedFormula ? [selectedFormula] : entry.source === 't'
    ? FORMULAS_TUNEL.receitas.filter(recipe => cfNorm(recipe.numero + ' · ' + recipe.receita) === name)
    : FORMULAS_EXTRATORAS.receitas.filter(recipe =>
      cfNorm(recipe.numero + ' - ' + recipe.receita) === name);
  if (!formulas.length) return;

  const choices = panel.querySelector('[data-inline-formula]');
  const charges = panel.querySelector('[data-inline-load]');
  const costing = panel.querySelector('[data-inline-costing]');
  const formulaDetails = choices.closest('details');
  if (formulaDetails) formulaDetails.hidden = false;
  choices.closest('label').hidden = formulas.length === 1;
  choices.innerHTML = formulas.map((recipe, index) => '<option value="' + index +
    '">' + esc(recipe.nome_maquina ?? 'Túnel') + '</option>').join('');

  const renderCharge = () => {
    const recipe = formulas[Number(choices.value)];
    const load = loads.find(item => item.id === charges.value);
    const kg = autoKg(load);
    const total = load ? autoCost(recipe.custo_R_kg, load) : 'Sem carga no período';
    costing.innerHTML = '<p><strong>Custo de referência desta carga:</strong> ' + esc(total) + '</p>' +
      inlineRecipeTable(['Canal / produto', 'Dose ml/kg', 'Dose na carga · ml', 'Preço R$/L', 'Custo na carga'], recipe.produtos
        .filter(product => product.dose_ml_kg > 0)
        .map(product => [
          'CH' + product.canal + ' · ' + (product.produto_cadastrado ?? product.produto),
          fmt(product.dose_ml_kg, 3), kg == null ? '—' : fmt(kg * product.dose_ml_kg, 2),
          product.preco_R_L == null ? '—' : fmt(product.preco_R_L, 4),
          kg == null || product.custo_R_kg == null ? '—' : 'R$ ' + fmt(kg * product.custo_R_kg, 4)
        ]));
  };
  let loads = [];
  const renderChoices = () => {
    const recipe = formulas[Number(choices.value)];
    const key = entry.source === 't' ? 't-' + recipe.numero : 'e-' + recipe.id;
    loads = autoLoadRows([key], entry.ws);
    charges.innerHTML = autoOptions(loads, loads[0]);
    charges.disabled = !loads.length;
    renderCharge();
  };
  choices.onchange = renderChoices;
  charges.onchange = renderCharge;
  renderChoices();
}

function toggleInlineRecipe(button) {
  const row = button.closest('tr');
  const table = row.closest('table');
  const wrapper = table.parentElement;
  const scroller = getComputedStyle(wrapper).overflowY === 'auto' && wrapper.scrollHeight > wrapper.clientHeight
    ? wrapper : document.scrollingElement;
  const top = row.getBoundingClientRect().top;
  const previous = row.parentElement.querySelector(':scope > .inline-recipe-row');
  const wasOpen = button.getAttribute('aria-expanded') === 'true';
  if (previous) {
    const previousButton = previous.previousElementSibling.querySelector('[aria-expanded="true"]');
    previousButton?.setAttribute('aria-expanded', 'false');
    previousButton?.removeAttribute('aria-controls');
    previous.remove();
  }
  const maintainPosition = () => {
    scroller.scrollTop += row.getBoundingClientRect().top - top;
  };
  if (wasOpen) {
    maintainPosition();
    return null;
  }

  const item = document.createElement('tr');
  item.className = 'inline-recipe-row';
  const cell = item.insertCell();
  cell.colSpan = row.cells.length;
  cell.id = table.id + '-inline-composition';
  button.setAttribute('aria-controls', cell.id);
  button.setAttribute('aria-expanded', 'true');
  return {
    cell,
    place() {
      row.after(item);
      maintainPosition();
    }
  };
}

function openInlineFormula(source, recipe, button) {
  const detail = toggleInlineRecipe(button);
  if (!detail) return;
  const { cell, place } = detail;
  const rate = recipe.custo_R_kg;
  cell.innerHTML = '<section><h4>' + esc(names[source] + ' · ' + recipe.numero + ' · ' + recipe.receita) + '</h4>' +
    '<p>Custo da fórmula: <strong>' + (rate == null ? 'Preço faltante' : fmt(Number(rate) * 100, 2) + ' centavos/kg') +
    '</strong></p><p>Composição cadastrada e custo de referência pela carga selecionada.</p>' +
    '<div class="inline-recipe-controls"><label>Equipamento<select data-inline-formula></select></label>' +
    '<label>Carga no recorte<select data-inline-load></select></label></div><div data-inline-costing></div></section>';
  inlineRecipeFormula({source, name: recipe.receita, ws: state.weeks}, cell, recipe);
  if (recipe.fases?.length) {
    cell.querySelector('section').insertAdjacentHTML('beforeend', '<details><summary>Dosificações por fase</summary>' +
      inlineRecipeTable(['Fase', 'Dosificação', 'Canal / produto', 'Atraso (s)', 'Dose ml/kg', 'Preço R$/L'], recipe.fases.map(phase =>
        [phase.fase, phase.dosificacao, 'CH' + phase.canal + ' · ' + phase.produto, phase.atraso_segundos ?? '—',
          fmt(phase.dose_ml_kg, 3), phase.preco_R_L == null ? '—' : fmt(phase.preco_R_L, 4)])) + '</details>');
  }
  place();
}

function openInlineRecipe(entry, button) {
  const detail = toggleInlineRecipe(button);
  if (!detail) return;
  const { cell, place } = detail;
  const fromTunnel = entry.source === 't';
  const methods = fromTunnel
    ? 'Histórico estimado por rateio do peso do túnel. Preços por vigência.'
    : 'Histórico simulado com preços de referência e pesos nominais das extratoras.';
  const snapshot = [
    ['Ciclos', fmt(entry.c)], [fromTunnel ? 'Kg registrados' : 'Kg nominais', fmt(entry.kg, 1)],
    ['Custo por lavagem', entry.unit == null ? 'Sem base' : money(entry.unit)],
    ['Custo por kg da receita', entry.rate == null ? 'Sem base' : fmt(entry.rate * 100, 2) + ' centavos/kg'],
    ['Total estimado no recorte', entry.cost == null ? 'Sem base' : money(entry.cost)]
  ];
  const products = inlineRecipeProducts(entry);
  const weeks = entry.ws.flatMap(week => {
    const record = recipeGroups(entry.source, [week]).find(value => value.recipe === entry.name);
    return record ? [[isoName(week), fmt(fromTunnel ? record.costCycles : record.c),
      fmt(fromTunnel ? record.costKg : record.kg, 1), record.cost == null ? 'Sem base' : money(record.cost)]] : [];
  });
  cell.innerHTML = '<section><h4>' + esc(names[entry.source] + ' · ' + entry.name) + '</h4><p>' + methods +
    '</p><dl>' + snapshot.map(([label, value]) => '<div><dt>' + esc(label) + '</dt><dd>' + esc(value) + '</dd></div>').join('') +
    '</dl><h5>Produtos e dosagens no recorte</h5>' +
    inlineRecipeTable(['Canal / produto', 'ml/lavagem', 'ml/kg receita', 'Preço R$/L', 'Litros', 'Custo total'],
      products.map(product => ['CH' + product.channel + ' · ' + product.label,
        entry.c > 0 ? fmt(product.ml / entry.c, 2) : 'Sem base',
        entry.kg > 0 ? fmt(product.ml / entry.kg, 3) : 'Sem base',
        product.price == null ? '—' : fmt(product.price, 4), fmt(product.ml / 1000, 3), money(product.cost)])) +
    '<details><summary>Memória semanal do custo</summary>' +
    inlineRecipeTable(['Semana ISO', 'Ciclos na base', 'Kg da receita', 'Custo do recorte'], weeks) +
    '</details><details hidden><summary>Fórmula atual e custo por carga</summary>' +
    '<p>Referência da fórmula cadastrada. O histórico da tabela usa os cálculos do período.</p>' +
    '<div class="inline-recipe-controls"><label>Equipamento<select data-inline-formula></select></label>' +
    '<label>Carga no recorte<select data-inline-load></select></label></div><div data-inline-costing></div></details></section>';
  inlineRecipeFormula(entry, cell);
  place();
}
