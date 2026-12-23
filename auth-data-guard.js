/* Portal SGQ: nenhum dado operacional antes da validação da sessão. */
(() => {
 'use strict';
 window.GAO_AUTHENTICATED=false;
 const style=document.createElement('style');style.textContent='body:not([data-gao-authorized])>:not(#gao-supabase-auth-gate):not(script):not(style):not(link){display:none!important}';document.head.append(style);
 const original=window.fetch.bind(window),api='https://fquzuxdqvhecijjuxbmg.supabase.co';
 window.fetch=function(input,init){
  const url=new URL(typeof input==='string'||input instanceof URL?input:input.url,location.href);
  const login=url.origin===api&&(/^\/auth\/v1\/(token|user|logout)([/?]|$)/.test(url.pathname)||url.pathname==='/functions/v1/portal-login');
  if(!window.GAO_AUTHENTICATED&&!login)return Promise.reject(Error('Entre no Portal antes de consultar dados.'));
  if(url.origin===location.origin&&url.pathname==='/api/chemical-history')return original(api+'/rest/v1/rpc/get_chemical_history',{method:'POST',headers:{apikey:'sb_publishable_icrk6TaZexgiSIq63zX_ng_40JGaYlJ',Authorization:'Bearer '+window.GAO_AUTH_SESSION.access_token,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(15000)});
  return original(input,init);
 };
})();
