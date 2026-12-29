/* Fase 2/B: catálogo único da navegação. Não altera os lançamentos. */
(()=>{
'use strict';
const groups=[
 ['painel','Painel','/#painel',[]],
 ['rouparia','Rouparia','/rouparia',[
  ['Programação','/rouparia/contratos'],['Lançar entregas','/rouparia/rotas'],['Lançar coletas e pesagem','/rouparia/coletas'],['Nova solicitação','/rouparia/solicitacoes/nova'],['Fila de solicitações','/rouparia/solicitacoes'],['Ocorrências','/rouparia/ocorrencias'],['Histórico','/rouparia/historico']]],
 ['producao','Produção','/#producao-central',[
  ['Central de Produção','/#producao-central'],['Relave','/quimicos/relave'],['Costura','/producao/costura'],['Análises químicas','/producao/analises-quimicas']]],
 ['quimicos','Químicos','/quimicos',[
  ['Painel de custos','/quimicos'],['Lançamentos','/quimicos?tela=lancamento'],['Histórico de custos','/quimicos?tela=historico'],['Produtos e fornecedores','/quimicos/produtos'],['Inventário','/quimicos/inventario'],['Compras de químicos','/quimicos/compras']]],
 ['qualidade','Qualidade','/#qualidade',[
  ['Rotina e gestão','/#qualidade'],['Resíduos','/quimicos#residuos'],['Receitas de lavagem','/#qualidade-receitas-lavagem']]],
 ['enxoval','Enxoval','/enxoval-tecidos',[
  ['Portal da Facção','/enxoval-tecidos/faccao'],['Gestão de Enxoval','/producao/gestao-enxoval']]],
 ['indicadores','Indicadores','/#indicadores-performance',[]],
 ['administracao','Cadastros e acessos','/#administracao',[
  ['Usuários','/#administracao'],['Papéis e permissões','/#administracao-papeis'],['Clientes e setores','/rouparia/cadastros'],['Importações','/#importacoes'],['Gestão de Pessoas','/rh/pessoas']]]
];
const exactPaths=new Set(['','/','/rouparia','/rouparia/contratos','/rouparia/rotas','/rouparia/coletas','/rouparia/cadastros','/rouparia/solicitacoes','/rouparia/solicitacoes/nova','/rouparia/ocorrencias','/rouparia/historico','/quimicos','/quimicos/relave','/quimicos/inventario','/quimicos/compras','/quimicos/produtos','/qualidade','/producao/quimicos','/producao/costura','/producao/costura/lancar','/producao/analises-quimicas','/producao/analises-quimicas/lancar','/producao/gestao-enxoval','/enxoval-tecidos','/enxoval-tecidos/faccao','/administracao','/admin','/administracao/clientes','/indicadores-performance','/rh/pessoas']);
const hashes=new Set(['','#painel','#producao-central','#producao-qualidade','#qualidade','#qualidade-costura','#qualidade-enxoval','#qualidade-receitas-lavagem','#administracao','#administracao-papeis','#administracao-clientes','#indicadores-performance','#importacoes','#residuos','#residuos-novo','#residuos-historico','#relave']);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const urlOf=v=>new URL(typeof v==='string'?v:(v?.href||location.href),'https://portal.invalid');
function normalize(value){
 const u=urlOf(value),path=u.pathname.replace(/\/+$/,'')||'/';
 if(path==='/login')return '/#painel';
 const requests={'entrega':'ROUPA_EXTRA','coleta':'COLETA_EXTRA','forracao':'FORRACAO_LEITO','extra':'ROUPA_EXTRA'};
 const legacy=path.match(/^\/rouparia\/solicitacoes\/(entrega|coleta|forracao|extra)$/);
 if(legacy)return '/rouparia/solicitacoes/nova?tipo='+requests[legacy[1]];
 if(path==='/rouparia/forracoes')return '/rouparia/solicitacoes?tipo=FORRACAO_LEITO';
 if(path==='/compras'||u.hash==='#compras')return '/enxoval-tecidos?acao=compras';
 if(path==='/importacoes')return '/#importacoes';
 if(path==='/qualidade'&&!u.hash)return '/#qualidade';
 if(path==='/quimicos/historico')return '/quimicos?tela=historico';
 if(path==='/quimicos/importacao')return '/#importacoes';
 const oldGroups={'#rouparia':'/rouparia','#quimicos':'/quimicos','#enxoval':'/enxoval-tecidos','#faccao':'/enxoval-tecidos/faccao','#indicadores':'/#indicadores-performance'};
 if(path==='/'&&oldGroups[u.hash])return oldGroups[u.hash];
 if(u.hash==='#producao'||path==='/producao')return '/#producao-central';
 return path+u.search+u.hash;
}
function info(value){
 const u=urlOf(normalize(value||location)),p=u.pathname.replace(/\/+$/,'')||'/',h=u.hash;
 let group='painel';
 if(p.startsWith('/rh/')||p==='/admin'||p.startsWith('/administracao')||h.startsWith('#administracao')||h==='#importacoes'||p==='/rouparia/cadastros')group='administracao';
 else if(h.startsWith('#residuos')||p==='/qualidade'||h.startsWith('#qualidade-')&&h!=='#qualidade-costura'||h==='#qualidade'||h==='#producao-qualidade')group='qualidade';
 else if(p.startsWith('/enxoval-tecidos')||p==='/producao/gestao-enxoval')group='enxoval';
 else if(p.startsWith('/producao/')||p==='/quimicos/relave'||h==='#relave'||h==='#producao-central'||h==='#qualidade-costura')group='producao';
 else if(p.startsWith('/rouparia'))group='rouparia';
 else if(p.startsWith('/quimicos'))group='quimicos';
 else if(p==='/indicadores-performance'||h==='#indicadores-performance')group='indicadores';
 const known=exactPaths.has(p)&&hashes.has(h);
 return {group,known,path:p,hash:h,href:p+u.search+h,params:u.searchParams};
}
function render(){
 const current=info();
 return groups.map(([key,label,href,children])=>'<a href="'+href+'" data-nav-group="'+key+'" '+(key==='producao'?'data-production-link ':'')+'class="'+(current.known&&current.group===key?'active':'')+'"'+(current.known&&current.href===href?' aria-current="page"':'')+'>'+label+'</a>'+(children.length?'<div class="gao-subnav '+(current.group===key?'gao-menu-open':'')+'" data-nav-children="'+key+'">'+children.map(([name,to])=>'<a href="'+to+'"'+(to==='/rh/pessoas'?' data-hr-link hidden':'')+' class="'+(current.known&&current.href===to?'active':'')+'"'+(current.known&&current.href===to?' aria-current="page"':'')+'>'+name+'</a>').join('')+(key==='enxoval'?'<div data-nav-extension="enxoval"></div>':'')+'</div>':'')).join('');
}
function content(){
 const r=info();
 if(!r.known)return '<section class="gao-card"><h1>Tela não encontrada</h1><p>O endereço não corresponde a uma tela do Portal.</p><a href="/#painel">Voltar ao Painel</a></section>';
 if(r.path==='/rh/pessoas')return '<h1>Gestão de Pessoas</h1><section class="gao-card" data-hr-host role="status">Conferindo acesso de RH e gerência…</section>';
 if(r.hash==='#importacoes')return '<h1>Importações</h1><section class="gao-card"><p>Escolha os dados que deseja importar. As validações e os históricos de cada módulo serão preservados.</p><nav aria-label="Importações"><a href="/enxoval-tecidos?acao=importar-planilha">Planilha de enxoval</a><a href="/enxoval-tecidos?acao=importar-rfid">Estoque RFID</a></nav></section>';
 return null;
}
window.GAONavigation=Object.freeze({groups,info,normalize,render,content});
if(typeof document==='undefined')return;
const clean=normalize(location);if(clean!==location.pathname+location.search+location.hash)history.replaceState(history.state,'',clean);
document.addEventListener('click',event=>{
 const a=event.target.closest?.('.gao-nav a[href]');
 if(!a||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
 event.preventDefault();event.stopImmediatePropagation();location.assign(normalize(a.getAttribute('href')));
},true);
let hrPromise,hrHost;
async function hrAccess(){
 if(!hrPromise)hrPromise=(async()=>{const s=await window.GAO_AUTH_READY;if(!s?.access_token)return false;
 const response=await fetch('https://aotvwmuddqkqrvadngsn.supabase.co/rest/v1/rpc/gao_hr_access',{method:'POST',headers:{apikey:'sb_publishable_ItinV-uY40ibPEegIcfotw_laEMvH-F',Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('Não foi possível conferir o acesso de RH.');return await response.json()===true;})();
 return hrPromise;
}
async function setupHr(){
 const host=document.querySelector('[data-hr-host]');if(host&&host===hrHost)return;
 if(host)hrHost=host;
 try{const allowed=await hrAccess();document.querySelectorAll('[data-hr-link]').forEach(a=>a.hidden=!allowed);
  if(!host?.isConnected)return;
  if(!allowed){host.textContent='Acesso restrito ao RH e à gerência autorizada.';return;}
  const m=await import('/quality-people-v1.mjs?v=2');if(host.isConnected)m.mountQualityPeople(host);
 }catch(e){if(host?.isConnected)host.textContent=e.message;}
}
let queued=false;
let importOpened=false;
function openImportTarget(){
 if(importOpened||location.pathname!=='/enxoval-tecidos')return;
 const selector=({'importar-planilha':'[data-fw-tab="workbook"]','importar-rfid':'[data-dimension-view="imports"]','compras':'[data-fw-tab="purchases"]'})[new URLSearchParams(location.search).get('acao')];
 if(!selector)return;
 const button=document.querySelector(selector);if(!button)return;
 importOpened=true;button.click();
}
new MutationObserver(()=>{if(queued)return;queued=true;queueMicrotask(()=>{queued=false;setupHr();openImportTarget();});}).observe(document.body,{childList:true,subtree:true});
setupHr();
})();
