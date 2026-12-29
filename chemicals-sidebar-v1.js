(()=>{
 'use strict';
 const options=[['painel','Painel'],['lancamento','Lançamento'],['historico','Histórico'],['relave','Relave'],['residuos','Resíduos'],['residuos-painel','Painel de resíduos'],['residuos-novo','Nova coleta'],['residuos-historico','Histórico de resíduos'],['principios','Princípios ativos e fornecedores'],['inventario','Inventário'],['sugestao','Sugestão de compra'],['importacao','Importação']];
 let selected='painel',lastTabs=null;
 const style=document.createElement('style');style.textContent='.gao-main .gao-tabs:has([data-sub="lancamento"]){display:none!important}.gao-sidebar .gao-chemical-subnav{display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:3px!important;margin:0 0 10px 14px!important;padding:4px 0 4px 12px!important;border-left:1px solid #ffffff59!important}.gao-sidebar .gao-chemical-subnav button{width:100%!important;min-width:0!important;min-height:44px!important;border:0!important;border-radius:8px!important;background:transparent!important;color:#dceefa!important;text-align:left!important;white-space:normal!important;font-size:14px!important;line-height:1.4!important;padding:9px 10px!important;touch-action:manipulation!important}.gao-sidebar .gao-chemical-subnav button.active,.gao-sidebar .gao-chemical-subnav button:hover{background:#2f6f9e!important;color:#fff!important}.gao-sidebar .gao-chemical-subnav .gao-waste-subitem{padding-left:22px!important;font-size:13px!important}.gao-sidebar .gao-chemical-subnav button[hidden]{display:none!important}';document.head.appendChild(style);
 function mount(){
  if(window.GAONavigation)return;
  const path=location.pathname.replace(/\/+$/,'');if(path!=='/quimicos'&&!path.startsWith('/quimicos/')){document.querySelector('.gao-chemical-subnav')?.remove();lastTabs=null;return;}
  const home=document.querySelector('.gao-nav > a[href="/quimicos"]'),tabs=document.querySelector('.gao-main .gao-tabs');if(!home||!tabs)return;
  if(tabs!==lastTabs){lastTabs=tabs;selected=tabs.querySelector('[data-sub].active')?.dataset.sub||'painel';}
  if(location.hash.startsWith('#residuos'))selected=({'#residuos':'residuos-painel','#residuos-novo':'residuos-novo','#residuos-historico':'residuos-historico'})[location.hash]||'residuos-painel';else if(path==='/quimicos/relave'||location.hash==='#relave')selected='relave';
  let menu=document.querySelector('.gao-chemical-subnav');if(!menu){menu=document.createElement('div');menu.className='gao-chemical-subnav';menu.setAttribute('role','group');menu.setAttribute('aria-label','Submenu Químicos');for(const[id,label]of options){const button=document.createElement('button');button.type='button';button.dataset.chemicalTarget=id;button.textContent=label;if(id.startsWith('residuos-'))button.className='gao-waste-subitem';menu.appendChild(button);}home.after(menu);}
  for(const button of menu.querySelectorAll('button')){if(button.dataset.chemicalTarget.startsWith('residuos-'))button.hidden=!selected.startsWith('residuos');const active=button.dataset.chemicalTarget===selected;if(button.classList.contains('active')!==active)button.classList.toggle('active',active);if(button.getAttribute('aria-current')!==(active?'page':'false'))button.setAttribute('aria-current',active?'page':'false');}
 }
 document.addEventListener('click',event=>{
  const button=event.target.closest('[data-chemical-target]');if(!button)return;
  const id=button.dataset.chemicalTarget;if(id.startsWith('residuos')){selected=id==='residuos'?'residuos-painel':id;window.dispatchEvent(new CustomEvent('gao-open-waste',{detail:{tab:id==='residuos-novo'?'launch':id==='residuos-historico'?'hist':'dash'}}));mount();return;}const tabs=document.querySelector('.gao-main .gao-tabs');const source=id==='relave'?tabs?.querySelector('[data-relave-tab],a[href="/quimicos/relave"],[data-sub="relave"]'):tabs?.querySelector('[data-sub="'+id+'"]');
  if(!source)return;selected=id;source.click();mount();setTimeout(mount,100);
 });
 window.addEventListener('gao-waste-view',event=>{selected=event.detail.tab==='launch'?'residuos-novo':event.detail.tab==='hist'?'residuos-historico':'residuos-painel';mount();});
 new MutationObserver(mount).observe(document.documentElement,{childList:true,subtree:true});window.addEventListener('popstate',mount);window.addEventListener('hashchange',mount);mount();
})();
