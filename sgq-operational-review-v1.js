(() => {
  const source = document.getElementById('sgq-operational-review-data');
  const pages = source ? JSON.parse(source.textContent) : null;
  const endpoint = 'https://fquzuxdqvhecijjuxbmg.supabase.co/functions/v1/operational-review';
  const apikey = 'sb_publishable_icrk6TaZexgiSIq63zX_ng_40JGaYlJ';

  const loadSnapshot = async (module, token) => {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { apikey, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ module }),
      cache: 'no-store',
      signal: AbortSignal.timeout(20000)
    });
    if (!response.ok) throw Object.assign(new Error('Falha ao abrir a revisão.'), { status: response.status });
    return new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).text();
  };

  const token = () => window.GAO_AUTH_SESSION?.access_token;

  const modules = {
    chemicals: { title: 'Químicos', route: '#quimicos', target: '#chemical-week-dashboard' },
    sewing: { title: 'Costura', route: '#qualidade-costura', target: '.gao-main' }
  };
  const render = () => {
    const path = location.pathname.replace(/\/$/, '');
    const hash = location.hash;
    const plainChemical = path === '/quimicos' && !hash && !new URLSearchParams(location.search).has('tela');
    const selected = hash === modules.sewing.route ? 'sewing' : hash === modules.chemicals.route || plainChemical ? 'chemicals' : null;
    const current = document.getElementById('sgq-operational-review');
    if (current && current.dataset.module === selected) return;
    current?.remove();
    if (!selected || (!pages && !token())) return;
    const definition = modules[selected];
    const target = document.querySelector(definition.target);
    if (!target) return;

    const panel = document.createElement('section');
    panel.id = 'sgq-operational-review';
    panel.dataset.module = selected;
    panel.setAttribute('aria-label', (pages ? 'Prévia de ' : 'Painel auditado de ') + definition.title);
    const title = document.createElement('h2');
    title.textContent = (pages ? 'Prévia de ' : 'Painel auditado de ') + definition.title;
    const notice = document.createElement('p');
    notice.textContent = (pages ? 'Desenvolvimento · ' : 'Base auditada de 13/12/2026 · ') + 'somente leitura';
    const links = document.createElement('nav');
    links.setAttribute('aria-label', 'Módulos em revisão');
    for (const module of Object.values(modules)) {
      const link = document.createElement('a');
      link.href = location.protocol === 'file:' ? module.route : module === modules.chemicals ? '/quimicos' : '/#qualidade-costura';
      link.textContent = module.title;
      if (module === definition) link.setAttribute('aria-current', 'page');
      links.append(link);
    }
    const frame = document.createElement('iframe');
    frame.title = 'Painel auditado de ' + definition.title;
    frame.setAttribute('sandbox', 'allow-scripts allow-downloads');
    frame.allowFullscreen = true;
    frame.referrerPolicy = 'no-referrer';
    if (pages) frame.srcdoc = pages[selected];
    const fullScreen = document.createElement('button');
    fullScreen.type = 'button';
    fullScreen.textContent = 'Abrir em tela inteira';
    fullScreen.addEventListener('click', () => {
      if (frame.requestFullscreen) void frame.requestFullscreen().catch(() => frame.focus());
      else frame.focus();
    });
    links.append(fullScreen);
    if (!pages) {
      const disclosure = document.createElement('details');
      const summary = document.createElement('summary');
      summary.textContent = 'Abrir painel auditado';
      const status = document.createElement('p');
      status.setAttribute('role', 'status');
      frame.hidden = fullScreen.hidden = true;
      disclosure.append(summary, status, frame);
      let loaded = false;
      let loading = false;
      disclosure.addEventListener('toggle', async () => {
        if (!disclosure.open || loaded || loading) return;
        loading = true;
        status.textContent = 'Carregando painel auditado…';
        try {
          let html;
          try {
            html = await loadSnapshot(selected, token());
          } catch (error) {
            if (error.status !== 401 || !window.GAO_REFRESH_SESSION) throw error;
            await window.GAO_REFRESH_SESSION();
            if (!token()) throw error;
            html = await loadSnapshot(selected, token());
          }
          if (!panel.isConnected || !token()) return;
          frame.srcdoc = html;
          frame.hidden = fullScreen.hidden = false;
          loaded = true;
          status.textContent = '';
        } catch (error) {
          status.textContent = error.status === 401 || error.status === 403
            ? 'Seu perfil ou sessão não tem acesso a esta revisão.'
            : 'A revisão está indisponível. Feche e reabra o painel para tentar novamente.';
        } finally {
          loading = false;
        }
      });
      panel.append(title, notice, links, disclosure);
    } else {
      panel.append(title, notice, links, frame);
    }
    target.before(panel);
  };
  addEventListener('hashchange', render);
  new MutationObserver(render).observe(document.getElementById('root'), { childList: true });
  window.GAO_AUTH_READY?.then(render);
  render();
})();
