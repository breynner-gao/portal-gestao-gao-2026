const VERSION='gao-campo-prod-r1';
// Pages redireciona /app/index.html para /app/. Guardar a resposta canônica evita
// responder a navegações com Response.redirected=true (ERR_FAILED no Chromium).
const SHELL=['/app/','/app/campo.css','/app/config.js','/app/campo.js','/app/core.mjs','/app/store.mjs','/app/auth.mjs','/app/updates.mjs','/app/exit.mjs','/app/Inter.woff2','/app/icon.svg','/app/icon-192.png','/app/icon-512.png','/app/manifest.webmanifest'];
self.addEventListener('install',event=>event.waitUntil(caches.open(VERSION).then(cache=>cache.addAll(SHELL))));
// Uma versão nova só é ativada após um clique explícito no aviso do app.
self.addEventListener('message',event=>{if(event.data==='ACTIVATE_BY_USER')self.skipWaiting();});
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('gao-campo-')&&k!==VERSION).map(k=>caches.delete(k))))));
self.addEventListener('fetch',event=>{const url=new URL(event.request.url);if(event.request.method!=='GET'||url.origin!==self.location.origin||!url.pathname.startsWith('/app'))return;
 if(event.request.mode==='navigate'){event.respondWith(caches.open(VERSION).then(async cache=>(await cache.match('/app/'))||fetch(event.request)));return;}
 if(!SHELL.includes(url.pathname))return;event.respondWith(caches.open(VERSION).then(async cache=>(await cache.match(url.pathname))||fetch(event.request)));
});
// Não armazena respostas de Supabase, tokens ou dados operacionais no Cache API.
