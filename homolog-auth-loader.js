/* Somente autenticação e faixa são executadas antes da validação da sessão. */
(() => {
 'use strict';
 async function start(){
  const session=await window.GAO_AUTH_READY;
  if(!session?.access_token||!window.GAO_HOMOLOG_AUTHENTICATED)return;
  for(const pending of document.querySelectorAll('script[type="application/gao-auth"]')){
   const script=document.createElement('script');
   for(const attribute of pending.attributes){
    if(['type','data-gao-type','data-gao-src','async','defer'].includes(attribute.name))continue;
    script.setAttribute(attribute.name,attribute.value);
   }
   const module=pending.dataset.gaoType==='module';
   if(module)script.type='module';
   const src=pending.dataset.gaoSrc;
   if(src)script.src=src;else script.textContent=pending.textContent;
   script.async=false;
   if(src||module){
    await new Promise((resolve,reject)=>{script.onload=resolve;script.onerror=()=>reject(Error('Módulo indisponível: '+(src||'interno')));pending.replaceWith(script);});
   }else pending.replaceWith(script);
  }
  document.dispatchEvent(new Event('DOMContentLoaded'));
 }
 const run=()=>start().catch(error=>{console.error('[Homologação]',error);const root=document.getElementById('root');if(root&&!root.textContent.trim())root.textContent='Não foi possível carregar o portal. Atualize a página.';});
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',run,{once:true});else run();
})();
