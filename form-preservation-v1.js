/* Protect editing DOM; drafts stay on this device, scoped to environment and user. */
(() => {
 'use strict';
 const dirty=new Set(),pending=new Map(),restored=new WeakSet(),TTL=24*60*60*1000;
 const originalInterval=window.setInterval.bind(window);
 let timer,flushing=false,permitUnload=false;
 const identity=()=>window.GAO_AUTH_SESSION?.user?.id;
 const editable=e=>e?.matches?.('input:not([type=password]):not([type=hidden]):not([type=file]):not([type=submit]):not([type=button]),select,textarea,canvas.v622-signature')&&!e.closest('#gao-supabase-auth-gate,#gao-auth-timeout');
 const visible=e=>e.isConnected&&!e.closest('[hidden],.v622-folded')&&!!e.getClientRects().length;
 const filters='.v622-controls,.v622-tabs,.g61-controls,.g61-shifts,.v68-toolbar,.v68-custom,.r2-toolbar,.waste-audit-filters,.ga-toolbar,[class$="-filters"],[class$="-toolbar"],[data-gao-filter]';
 function hasChanges(){for(const scope of dirty)if(scope.isConnected)return true;return false;}
 function busy(){return hasChanges()||[...document.querySelectorAll('.gao-main form,dialog[open],.g61-modal,.v622-open .v622-detail,[role=dialog][aria-modal=true]')].some(e=>visible(e)&&[...e.querySelectorAll('input,textarea,select,canvas')].some(editable));}
 function notice(){
  if(!document.body||!window.GAO_AUTHENTICATED)return;
  let n=document.getElementById('gao-editing-status');
  if(!n){n=document.createElement('div');n.id='gao-editing-status';n.setAttribute('role','status');n.style.cssText='position:fixed;bottom:8px;left:50%;transform:translateX(-50%);z-index:99998;max-width:94vw;padding:10px 16px;border:1px solid #d9ac45;border-radius:10px;background:#fff4d6;color:#583e07;font:600 14px Segoe UI,sans-serif;box-shadow:0 3px 14px #0002;pointer-events:none';document.body.append(n);}
  n.hidden=!busy();if(n.textContent!=='Atualização pausada enquanto você preenche')n.textContent='Atualização pausada enquanto você preenche';
  const locked=busy();document.querySelectorAll('.v622-controls input,.v622-controls select,.v622-tabs button,.g61-controls input,.g61-controls select,.g61-shifts button').forEach(e=>{if(locked&&!e.disabled){e.dataset.gaoEditLocked='1';e.disabled=true;}else if(!locked&&e.dataset.gaoEditLocked==='1'){delete e.dataset.gaoEditLocked;e.disabled=false;}});
 }
 function defer(key,fn){if(busy()){pending.set(key,fn);notice();return true;}return false;}
 function interval(fn,ms,...args){return originalInterval(()=>{if(!defer(fn,()=>fn(...args)))fn(...args);},ms);}
 function flush(){if(flushing||busy())return;flushing=true;const list=[...pending.values()];pending.clear();for(const fn of list){try{fn();}catch(e){console.warn('[Portal] Atualização pendente',e);}}flushing=false;}
 const key=id=>identity()?'gao.device-draft.v1:'+location.host+':'+identity()+':'+id:null;
 function read(id){try{const data=JSON.parse(localStorage.getItem(key(id))||'null');return data&&Date.now()-data.savedAt<TTL?data:null;}catch{return null;}}
 function fields(scope){return [...scope.querySelectorAll('input,select,textarea')].filter(editable);}
 const fieldKey=(e,i)=>[e.tagName,e.id||e.name||e.className,e.dataset.product||e.dataset.day||e.dataset.psector||'',i].join(':');
 function save(scope){
  const id=scope?.dataset.gaoDraft,k=id&&key(id);if(!k)return;
  const values=fields(scope).map((e,i)=>({key:fieldKey(e,i),value:e.value,checked:e.checked}));
  const canvas=scope.querySelector('canvas.v622-signature');
  const signature=canvas?.dataset.signed==='1'?canvas.toDataURL('image/png'):null;
  try{localStorage.setItem(k,JSON.stringify({id,savedAt:Date.now(),values,signature,meta:JSON.parse(scope.dataset.gaoDraftMeta||'{}')}));}
  catch{scope.dataset.draftError='1';const status=document.getElementById('gao-editing-status');if(status)status.textContent='Rascunho não salvo no aparelho. Mantenha esta tela aberta.';}
 }
 function saveAll(){document.querySelectorAll('[data-gao-draft]').forEach(scope=>{if(dirty.has(scope))save(scope);});}
 function changed(e){const element=e.target;if(!editable(element)||element.closest(filters)||element.matches('input[type=search]'))return;const scope=element.closest('[data-gao-draft]')||element.closest('form,dialog,.g61-modal,[role=dialog]')||element.closest('.gao-main');if(!scope)return;dirty.add(scope);clearTimeout(timer);timer=setTimeout(saveAll,200);notice();}
 function saved(scope){if(!scope)return;const id=scope.dataset.gaoDraft;if(id&&key(id))try{localStorage.removeItem(key(id));}catch{}dirty.delete(scope);}
 function restore(){
  for(const scope of document.querySelectorAll('[data-gao-draft]')){
   if(restored.has(scope)||!identity()||!scope.querySelector('input,select,textarea,canvas'))continue;
   const data=read(scope.dataset.gaoDraft);if(!data){restored.add(scope);continue;}
   const canvas=scope.querySelector('canvas.v622-signature');if(data.signature&&canvas&&!canvas.gaoRestoreSignature)continue;
   const values=new Map(data.values.map(v=>[v.key,v]));fields(scope).forEach((e,i)=>{const v=values.get(fieldKey(e,i));if(v){e.value=v.value;if(typeof v.checked==='boolean')e.checked=v.checked;}});
   if(data.signature&&canvas)canvas.gaoRestoreSignature(data.signature);
   restored.add(scope);dirty.add(scope);scope.dataset.draftRecovered='true';
   const n=document.createElement('p');n.setAttribute('role','status');n.textContent='Rascunho recuperado neste aparelho. Confira antes de salvar.';n.style.cssText='color:#096846;font-weight:700';scope.prepend(n);
  }
 }
 function latest(kind){if(!identity())return null;const prefix=key(kind+':');let result=null;try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(!k.startsWith(prefix))continue;const d=JSON.parse(localStorage.getItem(k));if(Date.now()-d.savedAt<TTL&&(!result||d.savedAt>result.savedAt))result=d;}}catch{}return result;}
 function requestReload(){saveAll();if(hasChanges()&&!confirm('Você tem alterações não salvas. Atualizar a página? O rascunho de entrega/coleta ficará neste aparelho.'))return;permitUnload=true;location.reload();}
 function versionAvailable(){if(document.getElementById('gao-new-version'))return;const b=document.createElement('button');b.id='gao-new-version';b.textContent='Nova versão disponível — atualizar';b.style.cssText='position:fixed;top:44px;right:12px;z-index:100001;background:#e4f4ff;color:#082d52;border:1px solid #1675b8;padding:12px;border-radius:10px';b.onclick=requestReload;document.body.append(b);}
 async function checkVersion(){if(!window.GAO_AUTHENTICATED)return;try{const r=await fetch('/portal-release.json',{cache:'no-store'});if(!r.ok)return;const next=await r.json();if(next.version&&next.version!==document.querySelector('meta[name=gao-release]')?.content)versionAvailable();}catch{}}
 document.addEventListener('input',changed,true);document.addEventListener('change',changed,true);document.addEventListener('gao:draft-change',changed,true);
 document.addEventListener('reset',e=>saved(e.target),true);
 document.addEventListener('click',e=>{const a=e.target.closest?.('a[href]');if(!a||!hasChanges()||a.target==='_blank'||e.ctrlKey||e.metaKey)return;const url=new URL(a.href,location.href);if(url.origin===location.origin&&url.pathname+url.search+url.hash!==location.pathname+location.search+location.hash&&!confirm('Você tem alterações não salvas. Deseja sair desta tela?')){e.preventDefault();e.stopImmediatePropagation();}},true);
 addEventListener('beforeunload',e=>{saveAll();if(hasChanges()&&!permitUnload){e.preventDefault();e.returnValue='Você tem alterações não salvas';}});
 addEventListener('pagehide',saveAll);
 let scheduled;new MutationObserver(mutations=>{if(mutations.every(m=>m.target.closest?.('#gao-editing-status,#gao-new-version')))return;clearTimeout(scheduled);scheduled=setTimeout(()=>{restore();notice();flush();},80);}).observe(document.documentElement,{childList:true,subtree:true});
 originalInterval(()=>{notice();flush();},1000);originalInterval(checkVersion,60000);
 window.GAO_FORM_GUARD={busy,hasChanges,defer,interval,changed,saveAll,saved,restore,latest,requestReload,versionAvailable};
})();
