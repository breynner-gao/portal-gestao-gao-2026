import fs from 'node:fs';
function edit(file,fn){const old=fs.readFileSync(file,'utf8'),next=fn(old);if(old===next)throw Error('Nenhuma alteração: '+file);fs.writeFileSync(file,next);}
function replace(s,a,b){if(!s.includes(a))throw Error('Trecho não encontrado: '+a.slice(0,90));return s.replace(a,b)}
edit('indicators-performance-v176.mjs',s=>{
 s=replace(s,"import { mountQualityPeople } from './quality-people-v1.mjs?v=2';",'/* Gestão de Pessoas está no módulo restrito /rh/pessoas. */');
 s=replace(s,'  <section class="ip176-card" data-quality-people aria-label="Gestão de Pessoas"></section>','');
 s=replace(s,"  const people = section.querySelector('[data-quality-people]');",'');s=replace(s,'  if (people) mountQualityPeople(people);','');
 s=replace(s,'function ensureNav() {','function ensureNav() {\n  if(window.GAONavigation)return;');
 s=replace(s,"const isMainPath = () => location.pathname === '/indicadores-performance' || location.pathname.startsWith('/indicadores-performance/');","const isMainPath = () => location.pathname === '/indicadores-performance';");
 return s;
});
edit('portal-gestao-gao-v316-indicadores-loop-fix/src/quality-management-v142.js',s=>replace(s,"location.pathname===LEGACY_ROUTE||location.pathname.startsWith(LEGACY_ROUTE+'/')","location.pathname===LEGACY_ROUTE"));
edit('src/rouparia-operations-v2.js',s=>{
 s=replace(s,'  const routes = {','  const routes = {\n    "/rouparia/solicitacoes/nova": ["Nova solicitação", ""],');
 s=replace(s,'    const [title, type] = routes[route()];','    const requestedRoute=route();\n    const [title] = routes[requestedRoute];\n    const types=[["ROUPA_EXTRA","Entrega / roupa extra"],["COLETA_EXTRA","Coleta"],["FORRACAO_LEITO","Forração"]];\n    const initial=new URLSearchParams(location.search).get("tipo")||"ROUPA_EXTRA";');
 s=replace(s,'      if (route() !== Object.keys(routes).find(k => routes[k][1] === type)) return;','      if (route() !== requestedRoute) return;');
 s=replace(s,"'<form id=\"r2-request\"><div class=\"r2-grid\">'+", "'<form id=\"r2-request\"><div class=\"r2-grid\"><label>Tipo de atendimento<select name=\"type\" required>'+types.map(([value,label])=>'<option value=\"'+value+'\" '+(initial===value?'selected':'')+'>'+label+'</option>').join('')+'</select></label>'+" );
 s=replace(s,'request_type:type,requested_at','request_type:d.type,requested_at');
 s=replace(s,'        if (!sectorsFor(c,cid)', '        if(!types.some(([type])=>type===d.type))return notice(box,"Selecione um tipo de atendimento válido.",true);\n        if (!sectorsFor(c,cid)');
 s=replace(s,'$("r2-client",box).value=""','$("#r2-client",box).value=""');
 s=replace(s,'if(p==="/rouparia/solicitacoes")return mountQueue()', 'if(p==="/rouparia/solicitacoes")return mountQueue(new URLSearchParams(location.search).get("tipo")==="FORRACAO_LEITO"?"FORRACAO_LEITO":"")');
 return s;
});
console.log('Menu e solicitação única preparados na cópia de homologação.');
