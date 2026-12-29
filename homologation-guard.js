/* Exclusivo da prévia isolada. Não integrar à produção. */
(() => {
  'use strict';
  window.GAO_HOMOLOG_AUTHENTICATED=false;
  window.GAO_AUTHENTICATED=false;
  const target = 'aotvwmuddqkqrvadngsn.supabase.co';
  Object.defineProperty(window, 'GAO_HOMOLOGATION', {value: Object.freeze({enabled:true, externalIntegrations:false, automaticJobs:false}), configurable:false});
  const style = document.createElement('style');
  style.textContent = '#gao-homologation-banner{position:fixed!important;inset:0 0 auto!important;z-index:2147483647!important;min-height:36px!important;padding:8px 12px!important;text-align:center!important;background:#ffd86a!important;color:#352800!important;font:800 14px/20px Segoe UI,Arial,sans-serif!important;letter-spacing:.06em!important;box-shadow:0 2px 8px #0004!important}html{scroll-padding-top:48px!important}body{padding-top:36px!important}.gao-mobile-menu-toggle{transform:translateY(36px)!important}.gao-auth-gate{top:36px!important}.gao-shell .gao-sidebar{padding-top:54px!important}';
  style.textContent+='body:not([data-gao-authorized])>:not(#gao-homologation-banner):not(#gao-supabase-auth-gate):not(script):not(style):not(link){display:none!important}';
  document.head.append(style);
  const show = () => {
    if (!document.body || document.getElementById('gao-homologation-banner')) return;
    const banner = document.createElement('div');
    banner.id='gao-homologation-banner'; banner.setAttribute('role','status');
    banner.textContent='AMBIENTE DE HOMOLOGAÇÃO'; document.body.prepend(banner);
  };
  new MutationObserver(show).observe(document.documentElement,{childList:true,subtree:true});
  show(); document.addEventListener('DOMContentLoaded',show,{once:true});
  const originalFetch = window.fetch.bind(window);
  window.fetch = function(input,init) {
    const url = new URL(typeof input==='string'||input instanceof URL?input:input.url,location.href);
    const loginRequest=url.hostname===target && (/^\/auth\/v1\/(token|user|logout)([/?]|$)/.test(url.pathname)||url.pathname==='/functions/v1/portal-login');
    if(!window.GAO_HOMOLOG_AUTHENTICATED&&!loginRequest)return Promise.reject(new Error('Entre na homologação antes de consultar dados.'));
    if(url.origin===location.origin && ['/homolog-chemical-history','/api/chemical-history'].includes(url.pathname)) {
      return (async()=>{
        const session=window.GAO_AUTH_SESSION || await window.GAO_AUTH_READY;
        if(!session?.access_token)throw new Error('Entre na homologação para consultar o histórico.');
        return originalFetch('https://aotvwmuddqkqrvadngsn.supabase.co/rest/v1/rpc/homolog_chemical_history',{method:'POST',headers:{apikey:'sb_publishable_ItinV-uY40ibPEegIcfotw_laEMvH-F',Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(15000)});
      })();
    }
    const method = String(init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const deniedHost = url.origin!==location.origin && url.hostname!==target;
    const deniedAction = url.hostname===target && (
      /^\/auth\/v1\/(signup|recover|invite|otp|resend|admin)(\/|$)/i.test(url.pathname) ||
      (/^\/functions\/v1\//.test(url.pathname) && url.pathname!=='/functions/v1/portal-login') ||
      /\/rpc\/.*(pontotel_import|crm_import|webhook|send_email|notify|notification)/i.test(url.pathname) ||
      (method!=='GET' && /\/rest\/v1\/chemical_portal_state$/.test(url.pathname))
    );
    if(deniedHost||deniedAction)return Promise.reject(new Error('Ação externa ou automática desativada na homologação.'));
    return originalFetch(input,init);
  };
})();
