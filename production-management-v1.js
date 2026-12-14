(function (root) {
  'use strict';

  const {reports,processes} = root.GAOProductionCatalog;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  })[c]);
  const routeByReport = {
    R01:['/#producao-qualidade','Rotina de Qualidade'],
    R02:['/producao/quimicos','Auditoria de Químicos'],
    R03:['/producao/quimicos','Custos de referência e fórmulas'],
    R05:['/producao/quimicos','Ciclos e cargas'],
    R06:['/rouparia/rotas','Programação de entregas'],
    R08:['/producao/gestao-enxoval?tela=quarentena','Bloqueios de enxoval'],
    R09:['/enxoval-tecidos/faccao','Portal da Facção'],
    R10:['/compras','Compras'],
    R11:['/producao/costura','Costura de reparos'],
    R12:['/producao/analises-quimicas','Análises químicas']
  };
  function facts(rows) {
    return '<dl>'+rows.map(([key,value])=>'<div><dt>'+esc(key)+'</dt><dd>'+esc(value)+'</dd></div>').join('')+'</dl>';
  }

  function reportPanel(report, preview) {
    const source = routeByReport[report.id];
    const cutoff = report.id === 'R02' || report.id === 'R03' ? '26/07 a 24/10/2026 · semanas legadas 31–43' : null;
    const total = cutoff ? root.GAOChemicalCost.summarize([GAOChemicalCost.auditedLegacy]) : null;
    const number = new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2});
    const amount = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
    // The production route exposes the catalog and links. The audit result itself is used in the offline preview.
    const memo = preview && total ? '<section aria-label="Memória do custo">'+facts([
      ['Custo de referência no recorte',amount.format(total.cost)],['Peso triado CRM',number.format(total.kg)+' kg'],
      ['Custo ponderado',number.format(total.centavos)+' centavos/kg'],['Limite pela meta',amount.format(total.limit)],
      ['Desvio acima da meta',amount.format(total.deviation)],['Cobertura','13 semanas legadas · evidência congelada em 13/12/2026']
    ])+'</section>' : '';
    return '<article><h2>'+esc(report.title)+'</h2><p>'+esc(report.question)+'</p>'+
      facts([['Recorte previsto',report.period],['Fórmula e medidas',report.measures],
        ['Fonte',source?.[1] ?? 'Fontes operacionais e financeiras a conciliar'],
        ['Cobertura e elegibilidade',report.gate],['Validação',report.readiness],
        ['Atualização','Catálogo revisado em 13/12/2026 · emissão integrada pendente'],
        ['Memória do relatório',report.detail]])+memo+
      (source&&!preview?'<a class="pm-action" href="'+source[0]+'">Abrir '+esc(source[1])+'</a>':'')+'</article>';
  }

  root.GAOMountProductionManagement = function (host, {preview=false} = {}) {
    if (!host) return;
    const sections=[['shift','Hoje na Produção'],['reports','Relatórios gerenciais'],['processes','Processos']];
    let active='shift';
    let selection=reports[1].id;
    function render() {
      host.innerHTML='<h1>Central de Produção</h1>'+
        (preview?'<p>Prévia de desenvolvimento · evidências de 13/12/2026</p>':'')+
        '<nav aria-label="Central de Produção">'+sections.map(([id,label])=>
          '<button type="button" data-section="'+id+'" aria-pressed="'+(id===active)+'">'+label+'</button>').join('')+
        '</nav><div data-active-section></div>';
      host.querySelectorAll('[data-section]').forEach(button=>button.onclick=()=>{
        active=button.dataset.section;
        render();
        host.querySelector('[aria-pressed=true]')?.focus();
      });
      const body=host.querySelector('[data-active-section]');
      if (active==='shift') {
        body.innerHTML='<article><h2>Minha fila do turno</h2><p>A fila integrada depende de eventos por etapa, turno, responsável e escopo autorizado.</p>'+
          '<h3>Posição do turno</h3><p>Não apurada. Aguardando vínculo entre comanda, carga e etapa.</p>'+
          (!preview?'<div class="pm-links"><a href="/#producao-qualidade">Rotina de Qualidade</a><a href="/rouparia/rotas">Programação de entregas</a><a href="/producao/costura">Costura de reparos</a></div>':'')+'</article>';
      } else if (active==='reports') {
        body.innerHTML='<label>Escolha o relatório <select data-report>'+reports.map(report=>
          '<option value="'+report.id+'" '+(report.id===selection?'selected':'')+'>'+esc(report.title)+'</option>').join('')+
          '</select></label><div data-report-content></div>';
        const select=body.querySelector('[data-report]');
        const show=()=>{selection=select.value;body.querySelector('[data-report-content]').innerHTML=reportPanel(reports.find(x=>x.id===selection),preview);};
        select.onchange=show;
        show();
      } else {
        body.innerHTML='<article><h2>16 processos da operação</h2>'+processes.map(process=>
          '<details><summary>'+esc(process.area)+'</summary>'+facts([['Perfil',process.role],['Tela proposta',process.screen],
            ['Registro da execução',process.fields],['Validação necessária',process.guard]])+'</details>').join('')+'</article>';
      }
    }
    render();
  };
})(globalThis);
