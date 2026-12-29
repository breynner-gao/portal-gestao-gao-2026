import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=n=>fs.readFileSync(new URL('../'+n,import.meta.url),'utf8');
function nav(path='/rouparia'){
 const location=new URL(path,'https://homolog.invalid');const context={URL,URLSearchParams,location};context.window=context;vm.createContext(context);vm.runInContext(read('portal-navigation-v2.js'),context);return context.GAONavigation;
}
test('exactly eight ordered groups; unique destinations between groups',()=>{
 const n=nav();assert.deepEqual(Array.from(n.groups,x=>x[1]),['Painel','Rouparia','Produção','Químicos','Qualidade','Enxoval','Indicadores','Cadastros e acessos']);
 const owners=new Map();for(const [group,,,items] of n.groups)for(const [,href] of items){assert.ok(!owners.has(href),'duplicate '+href);owners.set(href,group);}
 assert.equal(n.groups.find(g=>g[0]==='producao')[2],'/#producao-central');
});
test('Relave, Resíduos, Facção and access registries belong to their agreed groups',()=>{
 const n=nav();for(const [href,group] of [['/quimicos/relave','producao'],['/quimicos#residuos','qualidade'],['/enxoval-tecidos/faccao','enxoval'],['/producao/gestao-enxoval','enxoval'],['/rouparia/cadastros','administracao'],['/#importacoes','administracao'],['/rh/pessoas','administracao']])assert.equal(n.info(href).group,group);
});
test('legacy requests normalize into one form without carrying old query/hash',()=>{
 const n=nav();for(const [type,kind] of [['entrega','ROUPA_EXTRA'],['extra','ROUPA_EXTRA'],['coleta','COLETA_EXTRA'],['forracao','FORRACAO_LEITO']])assert.equal(n.normalize('/rouparia/solicitacoes/'+type+'?foo=bar#velho'),'/rouparia/solicitacoes/nova?tipo='+kind);
 assert.equal(n.normalize('/rouparia/forracoes'),'/rouparia/solicitacoes?tipo=FORRACAO_LEITO');
 assert.equal(n.normalize('/quimicos?x=1#producao'),'/#producao-central');
});
test('unknown paths and hashes show not found instead of a fallback dashboard',()=>{
 for(const path of ['/nada','/qualidade/inexistente','/administracao/erro','/indicadores-performance/erro','/#invalido']){const n=nav(path);assert.equal(n.info().known,false);assert.match(n.content(),/Tela não encontrada/);}
});
test('active leaf and its owning group are consistently highlighted',()=>{
 const html=nav('/quimicos#residuos').render();assert.match(html,/data-nav-group="qualidade" class="active"/);assert.match(html,/href="\/quimicos#residuos" class="active" aria-current="page"/);assert.doesNotMatch(html,/data-nav-group="quimicos" class="active"/);
});
test('people metrics are no longer loaded by Indicators; access is checked before HR import',()=>{
 const indicators=read('indicators-performance-v176.mjs');assert.doesNotMatch(indicators,/import .*quality-people|mountQualityPeople\(/);
 const source=read('portal-navigation-v2.js');assert.ok(source.indexOf('if(!allowed)')<source.indexOf("import('/quality-people"));assert.match(source,/data-hr-link hidden/);
});
test('unified request keeps operational persistence and validates selected type',()=>{
 const source=read('src/rouparia-operations-v2.js');assert.match(source,/name="type" required/);assert.match(source,/request_type:d.type/);assert.match(source,/types.some/);assert.match(source,/FORRACAO_LEITO/);assert.match(source,/created_by:c.uid/);
});
