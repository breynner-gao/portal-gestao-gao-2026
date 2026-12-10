import { readWastePdfPages } from './waste-mtr-import-v1.mjs?v=2';

const companyKey = value => String(value ?? '').trim().toUpperCase().replace(/^INDICOM$/, 'INDCOM');
const fmt = value => value == null ? '—' : new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits:2, maximumFractionDigits:2
}).format(value / 100);
const kg = value => {
  if (value == null || String(value).trim() === '') return null;
  const parsed = Number(String(value).trim().replace(',', '.'));
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) : null;
};
const dateBr = value => String(value ?? '').split('-').reverse().join('/');
const isoDate = value => {
  const date = value.split('/').reverse().join('-');
  const day = new Date(date + 'T12:00:00Z');
  return Number.isFinite(+day) && day.toISOString().slice(0,10) === date ? date : null;
};
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
}[char]));
const amount = value => Math.round(Number(value.replaceAll('.','').replace(',','.')) * 100);

export function parseIndcomPreNote(pages) {
  const text = pages.flat().map(line => line.replace(/\s+/g,' ').trim());
  if (!text.some(line => /\bINDCOM AMBIENTAL\b/i.test(line))) throw Error('Selecione uma pré-nota da Indicom.');
  const lines = [];
  const manifests = new Set();
  for (const line of text) {
    const match = line.match(/^(\d{2}\/\d{2}\/\d{4})\s+(\d+)\s+(\d+)\s+\S+\s+(\d+\/\d{4})\s+(\d[\d.,]*)\s/);
    if (!match) continue;
    const [,rawDate,collection,order,manifest,weight] = match;
    const date = isoDate(rawDate);
    const cents = amount(weight);
    const key = manifest.replace(/^0+/, '');
    if (!date || !Number.isSafeInteger(cents) || cents < 0 || manifests.has(key)) {
      throw Error('A pré-nota contém data, peso ou manifesto repetido que precisa de conferência.');
    }
    manifests.add(key);
    lines.push({date,collection,order,manifest:key,cents});
  }
  const totals = text.filter(line => /^totais\s*>/i.test(line))
    .map(line => line.match(/^totais\s*>\s*(\d[\d.,]*)/i)?.[1])
    .filter(Boolean).map(amount);
  if (!lines.length || !totals.length || totals.reduce((a,b) => a+b,0) !== lines.reduce((a,b) => a+b.cents,0)) {
    throw Error('A soma das linhas lidas não confere com o peso total da pré-nota. Confira o PDF selecionado.');
  }
  return lines;
}

function recordedWeight(row) {
  return kg(row.manifestKg) ?? (row.wasteKg > 0 ? kg(row.wasteKg) : null);
}

export function weightReviewIsCurrent(row) {
  const review = row.weightReview;
  return Boolean(review?.reviewedAt && review.date === row.date &&
    review.company === companyKey(row.company) && review.cents === recordedWeight(row) &&
    review.protocol === String(row.environmentProtocol ?? '').trim());
}

function groupByDate(rows) {
  const grouped = new Map();
  for (const row of rows) {
    if (!grouped.has(row.date)) grouped.set(row.date,[]);
    grouped.get(row.date).push(row);
  }
  return grouped;
}

export function comparePreNote(lines, rows) {
  const byDate = groupByDate(rows.filter(row => companyKey(row.company) === 'INDCOM'));
  const sourceDates = groupByDate(lines);
  return lines.map(line => {
    const candidates = byDate.get(line.date) ?? [];
    const sameWeight = candidates.filter(row => recordedWeight(row) === line.cents);
    const sameSourceWeight = sourceDates.get(line.date).filter(other => other.cents === line.cents);
    if (sameWeight.length === 1 && sameSourceWeight.length === 1 && sameWeight[0].id) {
      const row = sameWeight[0];
      const reviewed = weightReviewIsCurrent(row) && row.weightReview.manifest === line.manifest;
      return {...line, row, status:reviewed ? 'reviewed' : 'match'};
    }
    if (!candidates.length) return {...line,status:'missing'};
    if (candidates.length === 1 && sourceDates.get(line.date).length === 1 && !sameWeight.length) {
      return {...line,row:candidates[0],status:'different'};
    }
    return {...line,status:'ambiguous'};
  });
}

const labels = {
  match:'Peso confere', reviewed:'Peso conferido', missing:'Sem lançamento nessa data',
  different:'Peso divergente', ambiguous:'Mais de um vínculo possível'
};

export function recordWeightReviews(current, lines, selection, file, reviewer, reviewedAt) {
  const selected = new Set(selection);
  const liveRows = current.entries.filter(row => !current.deleted?.includes(row.id));
  const matches = comparePreNote(lines, liveRows).filter(item => item.status === 'match' && selected.has(item.row.id));
  if (matches.length !== selected.size) throw Error('O histórico mudou durante a conferência. Atualize a tela e confira a pré-nota novamente.');
  const byId = new Map(matches.map(item => [item.row.id,item]));
  return {...current, entries:current.entries.map(row => {
    const match = byId.get(row.id);
    if (!match) return row;
    return {...row,weightReview:{
      date:row.date, company:companyKey(row.company), cents:match.cents,
      protocol:String(row.environmentProtocol ?? '').trim(), manifest:match.manifest,
      collection:match.collection, order:match.order, file, reviewer, reviewedAt
    }};
  })};
}

export function mountCollectionReview(root, {getRows, saveReviews}) {
  const form = root.querySelector('[data-waste-history-filters]');
  const results = root.querySelector('[data-waste-pre-note-results]');
  const summary = root.querySelector('[data-waste-history-total]');
  const message = root.querySelector('[data-waste-pre-note-message]');
  const input = root.querySelector('[data-waste-pre-note]');
  const tableRows = [...root.querySelectorAll('[data-waste-history-id]')];
  let lines = [];
  let sourceName = '';

  function filterHistory() {
    const {month,company,search} = form.elements;
    const query = search.value.trim().toLocaleLowerCase('pt-BR');
    const visible = getRows().filter(row =>
      (!month.value || row.date?.slice(0,7) === month.value) &&
      (!company.value || companyKey(row.company) === company.value) &&
      (!query || [row.date,dateBr(row.date),row.company,row.environmentProtocol,row.weightReview?.manifest]
        .some(value => String(value ?? '').toLocaleLowerCase('pt-BR').includes(query))));
    const ids = new Set(visible.map(row => String(row.id)));
    const checked = new Map(visible.filter(weightReviewIsCurrent).map(row => [String(row.id),row.weightReview]));
    for (const element of tableRows) {
      const id = element.dataset.wasteHistoryId;
      element.hidden = !ids.has(id);
      const mark = element.querySelector('[data-waste-weight-review]');
      const review = checked.get(id);
      mark.textContent = review ? 'Peso conferido' : '';
      mark.title = review ? 'Pré-nota ' + review.file + ' · MTR ' + review.manifest : '';
    }
    const total = visible.reduce((sum,row) => sum + (recordedWeight(row) ?? 0),0);
    summary.textContent = `${visible.length} coletas · ${fmt(total)} kg registrados · ${visible.filter(weightReviewIsCurrent).length} com peso conferido`;
  }

  function showComparison() {
    if (!lines.length) {
      results.replaceChildren();
      return;
    }
    const comparison = comparePreNote(lines,getRows());
    const matches = comparison.filter(row => row.status === 'match');
    const checked = comparison.filter(row => row.status === 'reviewed');
    const issues = comparison.length - matches.length - checked.length;
    const total = list => fmt(list.reduce((sum,row) => sum + row.cents,0));
    results.innerHTML = `<p><strong>${escape(sourceName)}</strong> · ${total(comparison)} kg na pré-nota · ${total([...matches,...checked])} kg localizados · ${issues} pendências</p>
      <div style="overflow:auto"><table class="waste-table"><thead><tr>
        <th>Data</th><th>MTR da pré-nota</th><th>Protocolo no histórico</th><th>Pré-nota (kg)</th><th>Peso MTR/coleta (kg)</th><th>Diferença (kg)</th><th>Conferência</th>
      </tr></thead><tbody>${comparison.map(item => `<tr><td>${dateBr(item.date)}</td><td>${escape(item.manifest)}</td>
        <td>${escape(item.row?.environmentProtocol || '—')}</td><td>${fmt(item.cents)}</td>
        <td>${fmt(item.row ? recordedWeight(item.row) : null)}</td>
        <td>${fmt(item.row && recordedWeight(item.row) != null ? recordedWeight(item.row) - item.cents : null)}</td>
        <td>${item.status === 'missing' && item.cents === 0 ? 'Peso zero · sem lançamento' : labels[item.status]}</td></tr>`).join('')}</tbody></table></div>
      ${matches.length ? `<button type="button" class="waste-btn waste-primary" data-review-matches>Confirmar peso de ${matches.length} coletas</button>` : ''}`;
    const button = results.querySelector('[data-review-matches]');
    if (button) button.onclick = async () => {
      button.disabled = true;
      input.disabled = true;
      message.textContent = 'Salvando conferência…';
      try {
        await saveReviews(lines,matches.map(item => item.row.id),sourceName);
        message.textContent = `Pesos confirmados em ${matches.length} coletas.`;
        filterHistory();
        showComparison();
      } catch (error) {
        message.textContent = error.message;
        button.disabled = false;
      } finally {
        input.disabled = false;
      }
    };
  }

  form.onsubmit = event => event.preventDefault();
  form.oninput = filterHistory;
  input.onchange = async () => {
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    input.disabled = true;
    lines = [];
    showComparison();
    message.textContent = 'Comparando a pré-nota com o Histórico…';
    try {
      await window.GAO_CHEM_DB_LOAD?.();
      lines = parseIndcomPreNote(await readWastePdfPages(file));
      sourceName = file.name;
      const months = new Set(lines.map(line => line.date.slice(0,7)));
      form.elements.month.value = months.size === 1 ? [...months][0] : '';
      form.elements.company.value = 'INDCOM';
      form.elements.search.value = '';
      filterHistory();
      message.textContent = '';
      showComparison();
    } catch (error) {
      message.textContent = error.message;
    } finally {
      input.disabled = false;
    }
  };
  filterHistory();
}
