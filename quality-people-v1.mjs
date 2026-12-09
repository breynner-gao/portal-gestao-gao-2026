import { readPontoTel } from './quality-pontotel-import-v1.mjs?v=1';

const metrics = [
  'Faltas (pessoa-dia)', 'Pessoas com falta', 'Atestados',
  'Horas previstas', 'Horas ausentes', 'Atrasos e déficits', 'Absenteísmo por horas'
];

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => (
  {'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]
));
const date = value => (value ?? '').split('-').reverse().join('/');
const updated = new Intl.DateTimeFormat('pt-BR', {
  dateStyle:'short', timeStyle:'short', timeZone:'America/Sao_Paulo'
});

function status(host, message) {
  host.innerHTML = `<h2>Gestão de Pessoas</h2><p role="status">${message}</p>`;
}

export function mountQualityPeople(host) {
  status(host,'Carregando cadastro…');
  loadPeople().then(snapshots => {
    if (!host.isConnected) return;
    if (snapshots === null || !snapshots.length) {
      status(host,'Consulta disponível aos perfis autorizados da GAO.');
      return;
    }
    const snapshot = snapshots[0];
    render(host,snapshot);
    void mountPontoTel(host, snapshot.organization_id);
  }).catch(() => {
    if (host.isConnected) status(host,'Cadastro temporariamente indisponível. Abra o painel novamente para atualizar.');
  });
}

async function peopleRpc(name, parameters = {}) {
  const session = window.GAO_AUTH_SESSION || await window.GAO_AUTH_READY;
  if (!session?.access_token) return null;
  const response = await fetch('https://fquzuxdqvhecijjuxbmg.supabase.co/rest/v1/rpc/'+name, {
    method:'POST',
    headers:{
      apikey:'sb_publishable_icrk6TaZexgiSIq63zX_ng_40JGaYlJ',
      Authorization:'Bearer '+session.access_token,
      'Content-Type':'application/json'
    },
    body:JSON.stringify(parameters),
    signal:AbortSignal.timeout(name === 'quality_pontotel_import' ? 60000 : 15000)
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw Error(data?.message || 'Falha ao consultar Gestão de Pessoas.');
  return data;
}

function loadPeople() {
  return peopleRpc('quality_people_summary');
}

function render(host, snapshot) {
  const departments = snapshot.departments;
  host.innerHTML = `<div class="ip176-section-title"><h2>Gestão de Pessoas</h2>
    <span class="ip176-pill gray" data-people-point-status>Ponto aguardando dados</span></div>
    <p><strong>Período de acompanhamento</strong> · 01/01/2026 a 31/12/2026</p>
    <p><strong>Cadastro</strong> · ${snapshot.snapshot_on ? 'Retrato de '+date(snapshot.snapshot_on) : 'Aguardando cadastro'}</p>
    ${snapshot.imported_at ? `<p>Fonte: cadastro tratado de Funcionário. Importado em ${updated.format(new Date(snapshot.imported_at))}.</p>` : ''}
    ${departments.length ? `<label>Departamento
      <select data-people-department><option value="">Todos os departamentos</option>
      ${departments.map(({name}) => `<option value="${esc(name)}">${esc(name)}</option>`).join('')}</select></label>
      <p role="status"><strong data-people-total></strong> pessoas no retrato cadastral</p>
      <div class="ip176-table-wrap"><table class="ip176-table">
      <thead><tr><th scope="col">Departamento</th><th scope="col">Pessoas cadastradas</th></tr></thead>
      <tbody data-people-departments></tbody></table></div>` : ''}
    <div data-people-no-point><h3>Ponto e absenteísmo</h3>
    <p>O PontoTel ainda não forneceu jornada diária e ocorrências conciliadas. Cobertura de ponto confirmada: indisponível.
      A extração solicitada vai até 04/12/2026, conforme a disponibilidade da fonte. Os dias futuros ficam sem apuração.</p>
    <div class="ip176-table-wrap"><table class="ip176-table">
    <thead><tr><th scope="col">Indicador</th><th scope="col">Situação</th></tr></thead>
    <tbody>${metrics.map(metric => `<tr><th scope="row">${metric}</th><td>Aguardando dados</td></tr>`).join('')}</tbody></table></div>
    <p><strong>Fórmula</strong> · Horas de ausência apuradas ÷ horas previstas no mesmo recorte × 100. Sobreposições contam uma vez.</p>
    <p>Evolução semanal e distribuições por departamento, sexo, faixa etária e tempo de empresa aguardam base histórica conciliada.
      Departamento, cargo, escala e faixa etária do cadastro são do retrato atual.</p>
    </div><p>Recrutamento e permanência aguardam fonte específica.</p><section data-pontotel-panel></section>`;
  const select = host.querySelector('[data-people-department]');
  if (!select) return;
  const showDepartment = () => {
    const rows = departments.filter(row => !select.value || row.name === select.value);
    host.querySelector('[data-people-total]').textContent = rows.reduce((sum,row) => sum+row.employees,0);
    host.querySelector('[data-people-departments]').innerHTML = rows.map(row =>
      `<tr><th scope="row">${esc(row.name)}</th><td>${row.employees}</td></tr>`
    ).join('');
  };
  select.addEventListener('change',showDepartment);
  showDepartment();
}

const kindLabel = {
  deficit:'Outro déficit', atestado_dia:'Dia com rótulo de atestado',
  falta_pendente:'Referência a falta · pendente'
};
const show = value => value == null ? '—' : esc(value);
const rowTable = (headings, rows, empty) => `<div class="ip176-table-wrap"><table class="ip176-table">
  <thead><tr>${headings.map(heading => `<th scope="col">${heading}</th>`).join('')}</tr></thead>
  <tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')
    || `<tr><td colspan="${headings.length}">${empty}</td></tr>`}</tbody></table></div>`;

function renderPontoTel(result, personSelected) {
  if (!result.imported_at) return '<p>Fonte PontoTel · Aguardando importação do pacote conferido pelo RH.</p>';
  const counts = result.counts;
  return `<p><strong>Fonte</strong> · PontoTel. Carga em ${updated.format(new Date(result.imported_at))}.</p>
    <p><strong>Cobertura da carga</strong> · 19 de 21 vínculos, de 01/01/2026 ou da admissão até 04/12/2026.
      676 dias dos dois vínculos sem ponto localizado. A apuração de 04/12 está pendente. Dias após 04/12 ficam sem apuração.</p>
    <p><strong>Recorte selecionado</strong> · ${result.coverage.people} vínculos com fonte e ${result.coverage.days} jornadas registradas.</p>
    ${rowTable(['Registro provisório','Quantidade no recorte'],[
      ['Apontamentos de outro déficit',show(counts?.deficits)],
      ['Dias com rótulo de atestado',show(counts?.atestados_dias)],
      ['Referências a falta pendentes de conferência',show(counts?.faltas_pendentes)],
      ['Absenteísmo por horas','Pendente da carga líquida prevista']
    ],'Aguardando fonte.')}
    <p>Déficits da folha podem incluir saída antecipada e pausas. Dias com rótulo de atestado não identificam documentos distintos nem duração.
      As faltas pendentes ainda requerem validação do RH. Números provisórios para conferência.</p>
    <p>O filtro por departamento seleciona as pessoas pelo retrato de 04/12. O histórico de lotação permanece pendente.</p>
    ${personSelected ? `<h4>Jornadas · minutos</h4>${rowTable(['Data','Situação','Previstos','Trabalhados','Apuração'],
      (result.days || []).map(day => [date(day.date),show(day.status),show(day.planned),show(day.worked),show(day.review)]),
      'Sem jornada disponível para o vínculo neste período.')}
      <h4>Ocorrências · minutos</h4>${rowTable(['Data','Classificação','Minutos'],
      (result.occurrences || []).map(item => [date(item.date),show(kindLabel[item.kind]),show(item.minutes)]),
      counts ? 'Nenhuma ocorrência no recorte.' : 'Sem fonte para o recorte.')}` : ''}
    <p>O absenteísmo por horas exige horas ausentes conciliadas ÷ horas líquidas previstas no mesmo período × 100, descontando sobreposições uma única vez.</p>`;
}

async function mountPontoTel(host, org) {
  const panel = host.querySelector('[data-pontotel-panel]');
  if (!panel || !org) return;
  let initial;
  try {
    initial = await peopleRpc('quality_pontotel_detail',{p_org:org});
  } catch (error) {
    if (panel.isConnected) panel.textContent = 'PontoTel temporariamente indisponível. ' + error.message;
    return;
  }
  if (!panel.isConnected || !initial?.authorized) return;
  const departments = [...new Set((initial.people ?? []).map(person => person.departamento))].sort();
  panel.innerHTML = `<h3>Consulta restrita e importação PontoTel</h3>
    <details><summary>Importar pacote de ponto 2026</summary>
      <p>Selecione o ZIP ou os oito arquivos CSV e JSON do pacote. A verificação mostra os totais antes da gravação.</p>
      <input type="file" multiple accept=".zip,.csv,.json" aria-label="Pacote do PontoTel" data-point-files>
      <button type="button" data-point-commit disabled>Importar carga validada</button>
      <p data-point-import-message role="status"></p>
    </details>
    <form data-point-filters>
      <label>Departamento no cadastro <select name="department"><option value="">Todos</option>
        ${departments.map(value => `<option>${esc(value)}</option>`).join('')}</select></label>
      <label>Funcionário <select name="employee"><option value="">Todos os 21 vínculos</option></select></label>
      <label>Mês <input type="month" name="month" min="2026-01" max="2026-12"></label>
      <label>De <input name="start" type="date" min="2026-01-01" max="2026-12-31" value="2026-01-01" required></label>
      <label>Até <input name="end" type="date" min="2026-01-01" max="2026-12-31" value="2026-12-31" required></label>
      <button type="submit">Aplicar filtros</button>
    </form><div data-point-results></div>`;
  const form = panel.querySelector('[data-point-filters]');
  const fields = form.elements;
  const employee = fields.namedItem('employee');
  const department = fields.namedItem('department');
  const month = fields.namedItem('month');
  const start = fields.namedItem('start');
  const end = fields.namedItem('end');
  const resultHost = panel.querySelector('[data-point-results]');
  const fileInput = panel.querySelector('[data-point-files]');
  const commit = panel.querySelector('[data-point-commit]');
  const message = panel.querySelector('[data-point-import-message]');
  let validated = null;
  let revision = 0;
  function updateRoster(result) {
    const current = employee.value;
    employee.innerHTML = '<option value="">Todos os vínculos do recorte</option>' + (result.people ?? [])
      .filter(person => !department.value || department.value === person.departamento)
      .map(person => `<option value="${esc(person.empresa_codigo)}:${esc(person.matricula)}">${esc(person.nome)} · ${esc(person.matricula)} · ${esc(person.status)}</option>`).join('');
    if ([...employee.options].some(option => option.value === current)) employee.value = current;
  }
  function updateResult(result, selected) {
    if (!result.authorized) {
      panel.replaceChildren();
      return;
    }
    initial = result;
    if (result.imported_at) {
      host.querySelector('[data-people-point-status]').textContent = 'Ponto provisório · 19 de 21';
      host.querySelector('[data-people-no-point]').hidden = true;
    }
    updateRoster(result);
    resultHost.innerHTML = renderPontoTel(result, selected);
  }
  async function refresh() {
    const request = ++revision;
    const [company, person] = employee.value.split(':');
    resultHost.textContent = 'Consultando PontoTel…';
    try {
      const result = await peopleRpc('quality_pontotel_detail',{
        p_org:org, p_company:person ? company : null, p_employee:person || null,
        p_department:department.value || null, p_start:start.value, p_end:end.value
      });
      if (request === revision && panel.isConnected) updateResult(result,Boolean(person));
    } catch (error) {
      if (request === revision) resultHost.textContent = error.message;
    }
  }
  department.onchange = () => updateRoster(initial);
  month.onchange = () => {
    if (!month.value || !month.checkValidity()) return;
    const [year, number] = month.value.split('-').map(Number);
    start.value = month.value + '-01';
    end.value = month.value + '-' + new Date(Date.UTC(year,number,0)).getUTCDate();
  };
  form.onsubmit = event => { event.preventDefault(); void refresh(); };
  fileInput.onchange = async () => {
    const files = [...fileInput.files];
    fileInput.value = '';
    if (!files.length) return;
    validated = null;
    commit.disabled = true;
    fileInput.disabled = true;
    message.textContent = 'Verificando arquivos e vínculos…';
    try {
      const data = await readPontoTel(files);
      const result = await peopleRpc('quality_pontotel_import',{p_org:org,p_data:data,p_commit:false});
      validated = data;
      message.textContent = `Validação concluída. ${result.cadastros} cadastros, ${result.vinculos_localizados} vínculos localizados, ${result.jornadas} jornadas, ${result.ocorrencias} ocorrências e ${result.apontamentos} apontamentos. Carga provisória.`;
      commit.disabled = false;
    } catch (error) {
      message.textContent = error.message;
    } finally {
      fileInput.disabled = false;
    }
  };
  commit.onclick = async () => {
    if (!validated) return;
    commit.disabled = true;
    fileInput.disabled = true;
    message.textContent = 'Gravando carga validada…';
    try {
      const result = await peopleRpc('quality_pontotel_import',{p_org:org,p_data:validated,p_commit:true});
      message.textContent = result.status === 'ja_importado' ? 'Este pacote já consta no portal.' : 'Carga provisória importada.';
      validated = null;
      await refresh();
    } catch (error) {
      message.textContent = error.message;
    } finally {
      commit.disabled = !validated;
      fileInput.disabled = false;
    }
  };
  updateResult(initial,false);
}
