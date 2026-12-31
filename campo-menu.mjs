// Atalho local ao ambiente atual; não modifica rotas, formulários ou permissões.
export function mountCampoShortcut(doc=document){
 const reference=doc.querySelector('.gao-nav a[href="/rouparia/rotas"],.gao-nav a[href="/rouparia/coletas"],.gao-nav a[href="/rouparia/contratos"]');
 const menu=reference?.closest('.gao-subnav');
 if(!menu||menu.querySelector('a[href="/app/"]'))return;
 const link=doc.createElement('a');
 link.href='/app/';
 link.textContent='GAO no Campo';
 link.title='Abrir o app de entregas e coletas';
 link.dataset.campoShortcut='';
 menu.prepend(link);
}

export function installCampoShortcut(){
 let queued=false;
 const observer=new MutationObserver(()=>{
  if(queued)return;
  queued=true;
  queueMicrotask(()=>{queued=false;mountCampoShortcut();});
 });
 observer.observe(document.body,{childList:true,subtree:true});
 mountCampoShortcut();
}
