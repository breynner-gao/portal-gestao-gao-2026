// Runs in the audited chemistry panel's existing filter and load context.
const registeredTunnelPrograms = new Set(FORMULAS_TUNEL.receitas.map(recipe => recipe.numero));
const unmatchedTunnelPrograms = [...new Set(PESOS_CARGAS.tunel.map(row => row[3]))]
  .filter(program => !registeredTunnelPrograms.has(program));
const unmatchedLoads = document.createElement('details');
unmatchedLoads.id = 'sgq-unmatched-loads';
unmatchedLoads.className = 'panel';
const unmatchedSummary = document.createElement('summary');
const unmatchedBody = document.createElement('div');
unmatchedBody.className = 'scroll';
unmatchedLoads.append(unmatchedSummary, unmatchedBody);
formulaCompare.after(unmatchedLoads);

function renderUnmatchedLoads() {
  const rows = unmatchedTunnelPrograms.flatMap(program =>
    autoLoadRows(['t-' + program]).map(load => ({ program, load }))
  );
  const invalid = rows.filter(({ load }) => autoKg(load) == null).length;
  unmatchedSummary.textContent = 'Cargas do túnel sem fórmula atual · ' + rows.length +
    ' no período · ' + invalid + ' sem peso válido';
  unmatchedBody.innerHTML = rows.length
    ? '<table><thead><tr><th>Carga Vision</th><th>Programa</th><th>Peso registrado</th><th>Custo de referência</th></tr></thead><tbody>' +
      rows.map(({ program, load }) => '<tr><td>' + esc(autoStamp(load)) + '</td><td>' +
        esc(program) + '</td><td>' + (load.kg == null ? 'Sem peso' : fmt(load.kg, 1) + ' kg') +
        '</td><td>' + (autoKg(load) == null ? 'Sem peso válido' : 'Sem fórmula cadastrada compatível') +
        '</td></tr>').join('') + '</tbody></table>'
    : '<p>Sem cargas deste grupo no período selecionado.</p>';
}

const renderDecisionWithFormulas = renderDecision;
renderDecision = function () {
  renderDecisionWithFormulas();
  renderUnmatchedLoads();
};
renderUnmatchedLoads();
