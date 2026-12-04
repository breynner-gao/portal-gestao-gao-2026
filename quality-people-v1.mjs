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
    render(host,snapshots[0]);
  }).catch(() => {
    if (host.isConnected) status(host,'Cadastro temporariamente indisponível. Abra o painel novamente para atualizar.');
  });
}

async function loadPeople() {
  const session = window.GAO_AUTH_SESSION || await window.GAO_AUTH_READY;
  if (!session?.access_token) return null;
  const response = await fetch('https://fquzuxdqvhecijjuxbmg.supabase.co/rest/v1/rpc/quality_people_summary', {
    method:'POST',
    headers:{
      apikey:'sb_publishable_icrk6TaZexgiSIq63zX_ng_40JGaYlJ',
      Authorization:'Bearer '+session.access_token,
      'Content-Type':'application/json'
    },
    body:'{}',
    signal:AbortSignal.timeout(12000)
  });
  if (!response.ok) throw new Error('Falha ao consultar Gestão de Pessoas');
  return response.json();
}

function render(host, snapshot) {
  const departments = snapshot.departments;
  host.innerHTML = `<div class="ip176-section-title"><h2>Gestão de Pessoas</h2>
    <span class="ip176-pill gray">Ponto aguardando dados</span></div>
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
    <h3>Ponto e absenteísmo</h3>
    <p>O PontoTel ainda não forneceu jornada diária e ocorrências conciliadas. Cobertura de ponto confirmada: indisponível.
      A extração solicitada vai até 04/12/2026, conforme a disponibilidade da fonte. Os dias futuros ficam sem apuração.</p>
    <div class="ip176-table-wrap"><table class="ip176-table">
    <thead><tr><th scope="col">Indicador</th><th scope="col">Situação</th></tr></thead>
    <tbody>${metrics.map(metric => `<tr><th scope="row">${metric}</th><td>Aguardando dados</td></tr>`).join('')}</tbody></table></div>
    <p><strong>Fórmula</strong> · Horas de ausência apuradas ÷ horas previstas no mesmo recorte × 100. Sobreposições contam uma vez.</p>
    <p>Evolução semanal e distribuições por departamento, sexo, faixa etária e tempo de empresa aguardam base histórica conciliada.
      Departamento, cargo, escala e faixa etária do cadastro são do retrato atual.</p>
    <p>Recrutamento e permanência aguardam fonte específica.</p>`;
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
