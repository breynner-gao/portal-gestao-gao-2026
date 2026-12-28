(() => {
  const source = document.getElementById('sgq-operational-review-data');
  const pages = source ? JSON.parse(source.textContent) : null;
  const endpoint = 'https://aotvwmuddqkqrvadngsn.supabase.co/functions/v1/operational-review';
  const apikey = 'sb_publishable_ItinV-uY40ibPEegIcfotw_laEMvH-F';

  const loadSnapshot = async (module, token) => {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { apikey, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ module }),
      cache: 'no-store',
      signal: AbortSignal.timeout(20000)
    });
    if (!response.ok) throw Object.assign(new Error('Falha ao abrir o painel.'), { status: response.status });
    return new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).text();
  };

  const token = () => window.GAO_AUTH_SESSION?.access_token;
  const modules = {
    chemicals: { title: 'Químicos', route: '/producao/quimicos', hash: '#quimicos' },
    sewing: { title: 'Costura', route: '/producao/costura', hash: '#qualidade-costura' }
  };

  function makeFrame(module, html) {
    const frame = document.createElement('iframe');
    frame.title = 'Painel auditado de ' + module.title;
    frame.setAttribute('sandbox', 'allow-scripts allow-downloads');
    frame.referrerPolicy = 'no-referrer';
    frame.srcdoc = html;
    return frame;
  }

  async function openPanel(host, selected) {
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    status.textContent = 'Carregando ' + modules[selected].title + '…';
    host.replaceChildren(status);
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
      if (!host.isConnected || !token()) return;
      host.replaceChildren(makeFrame(modules[selected], html));
    } catch (error) {
      if (!host.isConnected) return;
      const denied = error.status === 401 || error.status === 403;
      status.textContent = denied ? 'Este painel exige uma sessão e um perfil com acesso.' : 'Não foi possível carregar o painel.';
      if (!denied) {
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.textContent = 'Tentar novamente';
        retry.onclick = () => void openPanel(host, selected);
        host.append(retry);
      }
    }
  }

  function renderPreview() {
    const host = document.querySelector('#gao-operational-review-route');
    const path = location.pathname.replace(/\/$/, '');
    const selected = host?.dataset.module ?? (location.hash === '#qualidade-costura' ? 'sewing'
      : location.hash === '#quimicos' || path === '/quimicos' ? 'chemicals' : null);
    const current = document.querySelector('#sgq-operational-review');
    if (current?.dataset.module === selected) return;
    current?.remove();
    if (!selected) return;
    const target = host ?? document.querySelector(selected === 'chemicals' ? '#chemical-week-dashboard' : '.gao-main');
    if (!target) return;

    const panel = document.createElement('section');
    panel.id = 'sgq-operational-review';
    panel.dataset.module = selected;
    const links = document.createElement('nav');
    links.setAttribute('aria-label', 'Módulos em revisão');
    for (const module of Object.values(modules)) {
      const link = document.createElement('a');
      link.href = location.protocol === 'file:' ? module.hash : module.route;
      link.textContent = module.title;
      if (module === modules[selected]) link.setAttribute('aria-current', 'page');
      links.append(link);
    }
    panel.append(links, makeFrame(modules[selected], pages[selected]));
    target.before(panel);
  }

  const render = () => {
    if (pages) return renderPreview();
    const host = document.getElementById('gao-operational-review-route');
    if (host?.dataset.module !== 'chemicals' || host.dataset.requested || !token()) return;
    host.dataset.requested = 'true';
    void openPanel(host, host.dataset.module);
  };
  addEventListener('hashchange', render);
  new MutationObserver(render).observe(document.getElementById('root'), { childList: true });
  window.GAO_AUTH_READY?.then(render);
  render();
})();
