import { audit, recipeStatus, costs, hydraulic, isoWeek, number, changes, priceAt } from './wash-recipe-rules.js?v=1';

const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const fmt = (n, digits=2) => n == null ? '—' : Number(n).toLocaleString('pt-BR',{maximumFractionDigits:digits});
const money = (n,digits=2) => n == null ? '—' : Number(n).toLocaleString('pt-BR',{style:'currency',currency:'BRL',minimumFractionDigits:digits,maximumFractionDigits:digits});
const today = () => new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const day = value => value ? value.slice(0,10).split('-').reverse().join('/') : '—';
const select = (items, value) => items.map(item => {
  const [id,label] = Array.isArray(item) ? item : [item,item];
  return `<option value="${esc(id)}" ${String(value ?? '')===String(id)?'selected':''}>${esc(label)}</option>`;
}).join('');
const table = (headers, rows) => rows.length ? `<div class="wr-scroll"><table><thead><tr>${headers.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(cell=>`<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<p class="wr-muted">Nenhum registro encontrado.</p>';
const field = (name, title, value, type='text', options='') => `<label>${esc(title)}<input name="${name}" type="${type}" value="${esc(value)}" ${options}></label>`;
const numField = (name,title,value,options='') => field(name,title,value,'number','min="0" step="any" '+options);
const dropdown = (name,title,items,value) => `<label>${esc(title)}<select name="${name}">${select(items,value)}</select></label>`;
const reasonField = () => field('reason','Justificativa','','text','required maxlength="2000"');
const btn = (label, action, value='') => `<button type="button" data-wr="${action}" data-value="${esc(value)}">${esc(label)}</button>`;
const block = (title, body, open=false) => `<details ${open?'open':''}><summary>${esc(title)}</summary>${body}</details>`;
const tabs = [['home','Dashboard'],['recipes','Receitas'],['prices','Saneantes e custos'],['audit','Auditoria'],['history','Histórico de alterações'],['simulate','Simulador de custos'],['production','Consumo previsto × realizado']];
const rateFields = [['freshRate','Água nova (R$/m³)'],['treatment','Tratamento da água nova (R$/m³)'],['recovery','Recuperação da água (R$/m³)'],['effluent','Tratamento de efluente (R$/m³)'],['effluentRatio','Fração do volume que vira efluente (0 a 1)']];
const numbers = (fd, names) => Object.fromEntries(names.map(key=>[key,number(fd.get(key))]));
const strings = (fd, names) => Object.fromEntries(names.map(key=>[key,String(fd.get(key)??'').trim()]));
const get = (rows,key) => rows.find(row=>row.item===key);
const latest = (items,kind) => [...new Map(items.filter(row=>row.kind===kind).map(row=>[row.item,row])).values()];
const safeLink = (value,label) => {
  try {const url=new URL(value);if(url.protocol==='https:')return `<a href="${esc(url.href)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`;} catch {}
  return '—';
};

export async function mountWash(host, api) {
  const rpc = (name, body={}) => api('rpc/'+name,'',{method:'POST',body});
  const state = {unit:'',units:[],items:[],evidence:[],tab:'home',search:'',filter:'',date:today(),year:today().slice(0,4),period:'',sort:'program',desc:false};
  let notice = '';
  const dialog = document.createElement('dialog');
  dialog.className='wr-dialog';
  const panel = document.createElement('div');
  panel.className='wr';
  host.replaceChildren(panel,dialog);
  if (!document.querySelector('link[href="/wash-recipe.css"]')) {
    const style=document.createElement('link'); style.rel='stylesheet'; style.href='/wash-recipe.css'; document.head.append(style);
  }
  const scope = () => ({p_unit:state.unit});
  const can = name => state.units.find(u=>u.id===state.unit)?.rights.includes('quality.wash.'+name);
  const manage=()=>can('manage'), financial=()=>manage()||can('finance'), auditor=()=>manage()||can('audit');
  const visible = key => ['home','recipes'].includes(key) || ['prices','simulate','production'].includes(key) && financial() || ['history','audit','production'].includes(key) && auditor();
  const recipeRows = () => latest(state.items,'recipe');
  const recipe = program => get(recipeRows(),program);
  const rates = () => latest(state.items,'rates')[0]?.payload ?? {};
  const prices = () => latest(state.items,'price').map(v=>({...v.payload,item:v.item,updatedAt:v.changedAt}));
  const reviews = () => latest(state.items,'audit');
  const margin = () => number(get(reviews(),'margem')?.payload.margin) ?? 4;
  const production = () => latest(state.items,'production');
  const status = row => recipeStatus(audit(row.payload,margin()));
  const summary = row => ({wr:hydraulic(row.payload,rates()), cr:costs(row.payload,prices(),state.date)});
  const openButton = row => btn(row.payload.program+' · '+row.payload.name,'recipe',row.item);
  const showError = error => {notice=message(error); render();};
  function message(error) {
    try {return JSON.parse(error.message).message || 'A operação falhou.';} catch {return error.message || 'A operação falhou.';}
  }
  async function refresh() {
    const expected=state.unit;
    const result = await rpc('wash_read',{p_unit:expected});
    if(state.unit!==expected)return;
    state.items=result.items;state.evidence=result.evidence;
    if(!visible(state.tab))state.tab='home';
    render();
  }
  function modal(title, body, save, saveLabel='Salvar') {
    if (dialog.open) dialog.close();
    dialog.innerHTML=`<form><header><h2>${esc(title)}</h2>${btn('Fechar','close')}</header>${body}<p class="wr-error" data-error role="alert"></p>${save?`<button class="wr-primary" type="submit">${esc(saveLabel)}</button>`:''}</form>`;
    dialog.onsubmit=save?async event=>{
      event.preventDefault();
      const form=event.currentTarget.querySelector('form');
      const submit=form.querySelector('[type=submit]');
      const error=form.querySelector('[data-error]');
      submit.disabled=true;error.textContent='';
      try {await save(new FormData(form),form);notice='Registro salvo.';dialog.close();await refresh();}
      catch(e) {error.textContent=message(e);}
      finally {submit.disabled=false;}
    }:event=>event.preventDefault();
    dialog.showModal();
  }
  async function saveVersion(kind,item,version,payload,reason) {
    await rpc('wash_save',{...scope(),p_kind:kind,p_item:item,p_version:version,p_payload:payload,p_reason:reason});
  }
  function render() {
    if (!host.isConnected) return;
    const content = state.unit && visible(state.tab) ? ({home,recipes,prices:priceList,audit:auditView,history,simulate,production:productionView}[state.tab])() : '<p>Seu perfil precisa de acesso a Receitas de Lavagem na unidade.</p>';
    panel.innerHTML=`<header class="wr-toolbar"><div><a href="/#qualidade">Gerência de Qualidade</a><h1>Gestão de Receitas de Lavagem</h1><p class="wr-muted">Túnel CLM</p></div>
      ${state.units.length?`<label>Unidade<select data-filter="unit">${select(state.units.map(u=>[u.id,u.name]),state.unit)}</select></label>`:''}</header>
      ${state.unit?`<nav aria-label="Receitas de lavagem">${tabs.filter(([key])=>visible(key)).map(([key,label])=>`<button type="button" data-wr="tab" data-value="${key}" aria-pressed="${state.tab===key}">${label}</button>`).join('')}</nav>`:''}
      <p class="wr-status" role="status">${esc(notice)}</p><section>${content}</section>`;
  }
  function home() {
    const rows = recipeRows();
    const data = rows.map(row=>({row,status:status(row),...summary(row)}));
    const counts = label => data.filter(x=>x.status===label).length;
    const values = data.filter(x=>x.cr.perKg!=null);
    const hydraulicRows=data.filter(x=>x.wr.total!=null);
    const weights = new Map();
    for (const row of production().filter(r=>r.payload.date?.slice(0,4)===state.year)) {
      const {program,weight}=row.payload;
      weights.set(program,(weights.get(program)??0)+(number(weight)??0));
    }
    const avg=(array,metric)=>{
      if(!array.length)return null;
      const weighted=array.filter(x=>weights.get(x.row.item)>0);
      const chosen=weighted.length?weighted:array;
      const weight=x=>weighted.length?weights.get(x.row.item):1;
      return chosen.reduce((sum,x)=>sum+metric(x)*weight(x),0)/chosen.reduce((sum,x)=>sum+weight(x),0);
    };
    const byCost=[...values].sort((a,b)=>b.cr.perKg-a.cr.perKg);
    const corrected=[...new Set(state.items.filter(row=>row.kind==='recipe'&&row.version>1&&/Ajuste confirmado/.test(row.justification??'')).flatMap(row=>{
      const previous=state.items.find(x=>x.kind==='recipe'&&x.item===row.item&&x.version===row.version-1);
      return row.payload.channels.filter(c=>previous?.payload.channels.find(x=>x.channel===c.channel)?.delay!==c.delay).map(c=>row.item+'-'+c.channel);
    }))].length;
    const kpis=[
      ['Receitas',rows.length,'recipes'],['Conformes',counts('Conforme'),'Conforme'],['Não conformes',counts('Não conforme'),'Não conforme'],['Pendentes',counts('Pendente'),'Pendente'],
      ['Atenção',counts('Atenção'),'Atenção'],['Retardos confirmados no CLM',corrected||'—',auditor()?'history':'recipes'],
      ['Água nova · média L/kg',fmt(avg(hydraulicRows,x=>x.wr.fresh)),'recipes'],
      ['Reúso · proporção do volume',avg(hydraulicRows,x=>x.wr.total)>0?fmt(100*avg(hydraulicRows,x=>x.wr.reused)/avg(hydraulicRows,x=>x.wr.total))+'%':'—','recipes']
    ];
    if(financial())kpis.push(['Custo químico médio · R$/kg',money(avg(values,x=>x.cr.perKg),5),'prices'],
      ['Maior custo químico',byCost[0]?byCost[0].row.payload.name+' · '+money(byCost[0].cr.perTon)+'/t':'—',byCost[0]?.row.item??'recipes'],
      ['Menor custo químico',byCost.length?byCost.at(-1).row.payload.name+' · '+money(byCost.at(-1).cr.perTon)+'/t':'—',byCost.at(-1)?.row.item??'recipes']);
    const priorPriceDate=prices().map(p=>p.validFrom).filter(date=>date<=state.date).sort().at(-1);
    const priorDate=priorPriceDate?new Date(Date.parse(priorPriceDate+'T00:00:00Z')-86400000).toISOString().slice(0,10):null;
    const impact=priorDate?values.map(x=>[x,costs(x.row.payload,prices(),priorDate).perKg]).filter(([,before])=>before!=null):[];
    if(financial())kpis.push(['Último reajuste · impacto médio R$/t',money(avg(impact.map(([x,before])=>({...x,before})),x=>(x.cr.perKg-x.before)*1000)),'prices']);
    const chart=(title, data, metric, format)=>{
      const top=Math.max(...data.map(metric),0);
      return `<article><h3>${title}</h3>${data.length?data.map(x=>`<button class="wr-bar" data-wr="recipe" data-value="${x.row.item}"><span>${esc(x.row.payload.name)}</span><span class="wr-track"><span style="width:${top?100*metric(x)/top:0}%"></span></span><strong>${format(metric(x))}</strong></button>`).join(''):'<p class="wr-muted">Aguardando base completa.</p>'}</article>`;
    };
    return `<div class="wr-toolbar">${field('date','Data de referência dos preços',state.date,'date','data-filter="date"')}${field('year','Ano da produção usada nas médias',state.year,'number','data-filter="year" min="2000" max="2100"')}${btn('Modo TV','tv')}</div><div class="wr-grid">${kpis.map(([label,value,target])=>`<button class="wr-kpi" data-wr="kpi" data-value="${target}"><span>${esc(label)}</span><strong>${esc(value)}</strong></button>`).join('')}</div>
      <p class="wr-muted">As médias usam o peso processado quando há volume registrado para receitas com dados completos. Sem essa base, usa-se a média simples das receitas completas.</p>
      <div class="wr-charts">${financial()?chart('Custo químico por receita · R$/t',values,x=>x.cr.perTon,money):''}
      ${financial()?chart('Custo químico por receita · R$/kg',values,x=>x.cr.perKg,n=>money(n,5)):''}
      ${chart('Água nova programada · L/kg',hydraulicRows,x=>x.wr.fresh,fmt)}${chart('Água reutilizada programada · L/kg',hydraulicRows,x=>x.wr.reused,fmt)}</div>${historicalCharts(rows)}`;
  }
  function historicalCharts(rows) {
    const versions=state.items.filter(x=>x.kind==='recipe');
    const dates=[...new Set([...prices().map(x=>x.validFrom),...versions.map(x=>x.payload.effectiveDate)].filter(d=>d&&d<=state.date))].sort().slice(-12);
    const timeline=dates.map(date=>{
      const snapshot=rows.map(row=>rowAt(row.item,date)).filter(Boolean);
      const valid=snapshot.map(x=>costs(x.payload,prices(),date).perTon).filter(x=>x!=null);
      const nonconforming=snapshot.filter(x=>status(x)==='Não conforme').length;
      return {date,mean:valid.length?valid.reduce((s,x)=>s+x,0)/valid.length:null,nonconforming,scope:snapshot.length};
    });
    const aggregate=new Map();
    for(const row of rows) {
      const c=summary(row).cr;
      if(c.perTon==null)continue;
      for(const item of c.rows.filter(x=>x.perKg!=null)){
        const key=item.channel.product||item.channel.code;
        aggregate.set(key,(aggregate.get(key)??0)+item.perKg*1000);
      }
    }
    const itemRows=[...aggregate.entries()].sort((a,b)=>b[1]-a[1]);
    return `<div class="wr-charts">${financial()?`<article><h3>Composição do custo químico</h3><p class="wr-muted">Soma dos custos por tonelada das receitas completas no recorte.</p>${table(['Saneante','Soma de R$/t'],itemRows.map(([key,v])=>[esc(key),money(v)]))}</article>`:''}
      ${auditor()||financial()?`<article><h3>Evolução por vigência registrada</h3>${table(['Data','Receitas','Não conformes',...(financial()?['Média simples (R$/t)']:[])],timeline.map(x=>[btn(day(x.date),'historyDate',x.date),x.scope,x.nonconforming,...(financial()?[money(x.mean)]:[])]))}</article>`:''}</div>`;
  }
  function filteredRecipes() {
    const query=state.search.toLocaleLowerCase('pt-BR');
    const rows=recipeRows().filter(row=>(!state.filter||status(row)===state.filter)&&`${row.item} ${row.payload.name}`.toLocaleLowerCase('pt-BR').includes(query)).map(row=>({row,...summary(row)}));
    const keys={program:x=>x.row.item,name:x=>x.row.payload.name,cycle:x=>x.row.payload.cycle,fresh:x=>x.wr.fresh,reused:x=>x.wr.reused,cost:x=>x.cr.perKg,ton:x=>x.cr.perTon,audit:x=>status(x.row),update:x=>x.row.changedAt};
    return rows.sort((a,b)=>{const f=keys[state.sort],v=f(a),w=f(b);if(v==null||w==null)return Number(v==null)-Number(w==null);return (state.desc?-1:1)*(typeof v==='number'?v-w:String(v).localeCompare(String(w),'pt-BR'));});
  }
  function recipes() {
    const head=(label,key)=>btn(label+(state.sort===key?(state.desc?' ↓':' ↑'):''),'sort',key);
    return `<div class="wr-toolbar">${field('search','Buscar receita',state.search,'search','data-filter="search"')}
     <label>Auditoria<select data-filter="filter">${select([['','Todas'],'Conforme','Não conforme','Atenção','Pendente'],state.filter)}</select></label>
     ${manage()?btn('Nova receita','edit'):''}${btn('Comparar receitas','compare')}${btn('Exportar Excel','export')}${btn('Imprimir / PDF','print')}</div>
     ${table([head('Programa','program'),head('Receita','name'),head('Tempo de ciclo','cycle'),head('Água nova (L/kg)','fresh'),head('Reúso (L/kg)','reused'),
      ...(financial()?[head('Químico (R$/kg)','cost'),head('Químico (R$/t)','ton')]:[]),head('Auditoria','audit'),head('Atualização','update'),'Ações'],
       filteredRecipes().map(({row,wr,cr})=>[row.item,esc(row.payload.name),fmt(row.payload.cycle),fmt(wr.fresh),fmt(wr.reused),
       ...(financial()?[money(cr.perKg,5),money(cr.perTon)]:[]),esc(status(row)),day(row.changedAt),btn('Abrir','recipe',row.item)]))}`;
  }
  function auditView() {
    const rows=recipeRows().flatMap(row=>audit(row.payload,margin()).map(result=>({row,result})));
    return `<div class="wr-toolbar"><p>Margem interna sugerida de ${margin()} s. Confirme a referência dos temporizadores na lavagem principal dos programas 10, 17 e 22.</p>${manage()?btn('Editar margem','margin'):''}</div>`+
    table(['Receita','Câmara','Produto','Água (s)','Químico (s)','Diferença (s)','Auditoria','Sugestão','Responsável','Prazo','Correção','Evidência'],rows.map(({row,result:r})=>{
      const key=row.item+'-'+r.channel.channel;
      const review=get(reviews(),key)?.payload ?? {};
      const suggestion=r.needsReview?'Investigar a referência dos temporizadores':r.suggested!=null?`Avaliar ${r.suggested} s`:r.status==='Pendente'?'Confirmar câmara, dosagem e tempos':'—';
      return [openButton(row),fmt(r.channel.chamber),esc(r.channel.code),fmt(r.waterDelay),fmt(r.channel.delay),fmt(r.diff),`<span class="wr-pill" data-status="${r.status}">${r.status}</span>`,esc(suggestion),
        esc(review.owner),day(review.due),btn(review.status||'Registrar','review',key),
        review.evidenceId?btn('Abrir foto','photo',review.evidenceId):esc(review.notes)];
    }));
  }
  function priceList() {
    const catalog=prices().sort((a,b)=>a.code.localeCompare(b.code)||b.validFrom.localeCompare(a.validFrom));
    const water=rates();
    const known=[...new Set(recipeRows().flatMap(r=>r.payload.channels.map(c=>c.product||c.code)).filter(Boolean))].sort();
    return `<div class="wr-toolbar">${field('date','Vigência para cálculo',state.date,'date','data-filter="date"')}${manage()?btn('Cadastrar preço','price')+btn('Editar tarifas de água','rates'):''}</div>
    <article><h3>Tarifas de água</h3><dl>${rateFields.map(([key,label])=>`<div><dt>${esc(label)}</dt><dd>${key==='effluentRatio'?fmt(water[key]):money(water[key])}</dd></div>`).join('')}</dl></article>
    <p class="wr-muted">Códigos em uso sem preço vigente no recorte · ${esc(known.filter(code=>!priceAt(catalog,code,state.date)).join(', ')||'Nenhum')}</p>`+
    table(['Código','Saneante','Fornecedor','Vigência','Embalagem','Valor','R$/kg','R$/L','OC / NF','Homologação','Documentos'],catalog.map(p=>{
      const price=p.pack>0&&p.amount!=null?p.amount/p.pack:null;
      return [manage()?btn(p.code,'price',p.item):(esc(p.code)),esc(p.name),esc(p.supplier),day(p.validFrom),esc(`${fmt(p.pack)} ${p.unit}`),money(p.amount),
        money(price==null?null:p.unit==='kg'?price:p.density>0?price/p.density:null),money(price==null?null:p.unit==='L'?price:p.density>0?price*p.density:null),
        esc([p.order,p.invoice].filter(Boolean).join(' / ')),esc(p.approval),safeLink(p.ficha,'Ficha técnica')+' · '+safeLink(p.fds,'FDS')];
    }));
  }
  const kindName={recipe:'Receita',price:'Preço de saneante',rates:'Tarifas',audit:'Auditoria',production:'Produção'};
  function history() {
    return table(['Data','Registro','Versão','Responsável','Justificativa','Ações'],[...state.items].sort((a,b)=>b.changedAt.localeCompare(a.changedAt)||b.version-a.version).map(row=>[
      esc(new Date(row.changedAt).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})),esc(kindName[row.kind]+' · '+row.item),row.version,esc(row.actorName||'Carga inicial'),
      esc(row.justification),btn('Conferir versão','version',JSON.stringify([row.kind,row.item,row.version]))]));
  }
  function productionView() {
    const periods=[['','Ano inteiro'],...new Map(production().filter(r=>r.payload.date.startsWith(state.year)).flatMap(({payload:{date}})=>[[date.slice(0,7),'Mês '+date.slice(0,7)],[isoWeek(date),'Semana '+isoWeek(date)],[date,'Dia '+day(date)]]))];
    const rows=production().filter(r=>{
      const date=r.payload.date;
      return state.period.includes('-W')?isoWeek(date)===state.period:date.startsWith(state.period||state.year);
    }).sort((a,b)=>b.payload.date.localeCompare(a.payload.date));
    const sum=(rows,key)=>rows.length&&rows.every(({payload})=>number(payload[key])!=null)?rows.reduce((s,x)=>s+Number(x.payload[key]),0):null;
    const groups=new Map();
    for(const row of rows){
      const date=row.payload.date;
      const key=!state.period?date.slice(0,7):state.period.length===7&&!state.period.includes('-W')?isoWeek(date):date;
      const group=groups.get(key)??[];group.push(row);groups.set(key,group);
    }
    const totals=[...groups].map(([key,group])=>[btn(key,'period',key),fmt(sum(group,'weight')),fmt(sum(group,'waterForecast')),fmt(sum(group,'waterActual')),
      ...(financial()?[money(sum(group,'costForecast')),money(sum(group,'costActual')),deviation(sum(group,'costActual'),sum(group,'costForecast'))]:[])]);
    return `<div class="wr-toolbar">${field('year','Ano',state.year,'number','data-filter="year" min="2000" max="2100"')}
      <label>Período<select data-filter="period">${select(periods,state.period)}</select></label>
      ${state.period?btn('Voltar ao período anterior','periodBack'):''}${manage()?btn('Registrar produção','log')+btn('Importar Excel','import'):''}</div>`+
      table(['Período','Peso (kg)','Água prevista (L)','Água realizada (L)',...(financial()?['Custo previsto','Custo realizado','Desvio do custo']:[])],totals)+
      table(['Data','Receita','Cargas','Peso (kg)','Água prevista (L)','Água realizada (L)','Desvio hídrico',...(financial()?['Custo previsto','Custo realizado','Desvio do custo']:[]),'Ações'],rows.map(row=>{
        const p=row.payload;
        return [day(p.date),recipe(p.program)?openButton(recipe(p.program)):esc(p.program),fmt(p.loads),fmt(p.weight),fmt(p.waterForecast),fmt(p.waterActual),deviation(p.waterActual,p.waterForecast,false),
          ...(financial()?[money(p.costForecast),money(p.costActual),deviation(p.costActual,p.costForecast)]:[]),
          btn(manage()?'Conferir / editar':'Conferir','log',row.item)];
      }));
  }
  function deviation(actual,forecast,isMoney=true) {
    if(actual==null||forecast==null)return '—';
    const diff=actual-forecast;
    return (isMoney?money(diff):fmt(diff)+' L')+(forecast?' · '+fmt(diff/forecast*100)+'%':'');
  }
  function simulate() {
    const rows=recipeRows();
    if(!rows.length)return '<p>Aguardando cadastro de receitas.</p>';
    const row=recipe(state.simProgram)||rows[0],r=row.payload;
    const channels=r.channels.filter(c=>c.code&&c.dose!==0);
    const current=costs(r,prices(),state.date);
    return `<form data-sim class="wr-form">${dropdown('simProgram','Receita',rows.map(x=>[x.item,x.item+' · '+x.payload.name]),row.item)}
     ${dropdown('channel','Canal a simular',[['','Selecione'],...channels.map(c=>[c.channel,c.code])],state.simChannel)}
     ${numField('dose','Nova dosagem')}${numField('amount','Novo preço da embalagem (R$)')}${field('supplier','Fornecedor simulado')}
     ${numField('pack','Embalagem simulada (kg ou L)')}${dropdown('unit','Unidade simulada',[['','Manter do cadastro'],'kg','L'])}${numField('density','Densidade simulada (kg/L)')}
     ${numField('load','Carga simulada (kg)',r.load)}${numField('monthly','Produção mensal (kg)')}${numField('fresh','Água nova simulada (L/kg)')}${numField('reused','Água reutilizada simulada (L/kg)')}
     <button class="wr-primary" type="submit">Calcular simulação</button></form>
     <p class="wr-muted">Custo químico vigente ${money(current.perKg,5)}/kg. A simulação usa a unidade de dosagem confirmada e os dados de embalagem disponíveis.</p><div data-result aria-live="polite"></div>`;
  }
  function simulateResult(form) {
    const fd=new FormData(form);
    const original=recipe(fd.get('simProgram')).payload;
    const copy=structuredClone(original), newPrices=prices();
    const edited=copy.channels.find(c=>String(c.channel)===fd.get('channel'));
    const changeset=numbers(fd,['dose','amount','pack','density','load','monthly','fresh','reused']);
    if(edited) {
      edited.dose=changeset.dose??edited.dose;
      const base=priceAt(newPrices,edited.product||edited.code,state.date);
      if(changeset.amount!=null||changeset.pack!=null||fd.get('unit')||fd.get('supplier')||changeset.density!=null) {
        edited.product='SIMULAÇÃO';
        newPrices.push({...base,code:edited.product,amount:changeset.amount??base?.amount,pack:changeset.pack??base?.pack,
          unit:fd.get('unit')||base?.unit,density:changeset.density??base?.density,supplier:fd.get('supplier')||base?.supplier,validFrom:state.date});
      }
    }
    const a=costs(original,prices(),state.date);
    const b=costs(copy,newPrices,state.date,changeset.load??original.load);
    const mult=(x,y)=>x==null||y==null?null:x*y;
    const current=hydraulic(original,rates());
    let sim=hydraulic(copy,rates(),changeset.load??original.load);
    if(changeset.fresh!=null||changeset.reused!=null) {
      const fresh=changeset.fresh??sim.fresh,reused=changeset.reused??sim.reused;
      sim=fresh==null||reused==null?{cost:null}:hydraulic({waterComplete:true,chambers:[{additions:1,valves:[{source:'nova',ratio:fresh},{source:'tanque1',ratio:reused}]}]},rates());
    }
    const annual=mult(changeset.monthly,12);
    const out=[['Custo químico por kg',a.perKg,b.perKg,5],['Custo químico por tonelada',a.perTon,b.perTon,2],['Custo químico por carga',a.perLoad,b.perLoad,2],
      ['Custo químico mensal',mult(a.perKg,changeset.monthly),mult(b.perKg,changeset.monthly),2],['Custo químico anual',mult(a.perKg,annual),mult(b.perKg,annual),2],
      ['Custo hídrico por kg',current.cost,sim.cost,5],
      ['Custo direto por kg',a.perKg==null||current.cost==null?null:a.perKg+current.cost,b.perKg==null||sim.cost==null?null:b.perKg+sim.cost,5]];
    panel.querySelector('[data-result]').innerHTML=table(['Indicador','Atual','Simulado','Diferença'],out.map(([l,x,y,d])=>[l,money(x,d),money(y,d),x==null||y==null?'—':money(y-x,d)+(x?' · '+fmt((y-x)/x*100)+'%':'')]));
  }
  function viewRecipe(row) {
    if(!row)return;
    const r=row.payload,{wr,cr}=summary(row);
    const general=[['Equipamento',r.equipment],['Tipo de lavagem',r.washType],['Modo',r.washMode],['Tempo de ciclo',r.cycle==null?'':r.cycle+' '+(r.cycleUnit||'(unidade a confirmar)')],
      ['Carga referência (kg)',r.load],['Capacidade mín. / máx. (kg)',fmt(r.minLoad)+' / '+fmt(r.maxLoad)],['Pressão de pressagem',r.pressure],
      ['Situação',r.status],['Última atualização',day(row.changedAt)],['Responsável',row.actorName],['Versão',row.version]];
    const photo=state.evidence.filter(e=>e.program===row.item);
    const pairs=arr=>`<dl>${arr.map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(v??'Pendente')}</dd></div>`).join('')}</dl>`;
    const chamberRows=r.chambers.flatMap(c=>c.valves.length?c.valves.map(v=>[c,v]):[[c,{}]]);
    modal(r.program+' · '+r.name,`${manage()?btn('Editar e aprovar versão','edit',r.program):''}${pairs(general)}
     ${r.investigate?'<p>Investigação aberta sobre a referência dos temporizadores da lavagem principal.</p>':''}
     ${block('Configuração hidráulica',pairs([['Atraso da lavagem principal (s)',r.mainWash?.waterDelay],['Temperatura adicional da lavagem principal (°C)',r.mainWash?.temperature],['Água nova (L/kg)',wr.fresh],['Reúso (L/kg)',wr.reused],['Total (L/kg)',wr.total],['Volume por carga (L)',wr.load],['Volume programado por tonelada (L)',wr.ton],['Reúso (%)',wr.pct]])+
     table(['Câmara','Atraso da água (s)','Válvula','L/kg','Mín. / máx. (L)','Temperatura (°C)','Nível mín. (mm)','Adições','Intervalo (s)','Drenagem (destino · atraso / duração)'],chamberRows.map(([c,v])=>[
       c.chamber,fmt(c.waterDelay),esc(v.label),fmt(v.ratio),fmt(v.min)+' / '+fmt(v.max),fmt(c.temperature),fmt(c.minLevel),fmt(c.additions),fmt(c.interval),
       esc(c.drains?.map(d=>d.dest+' · '+fmt(d.delay)+' / '+fmt(d.duration)).join(' | '))])),true)}
     ${block('Configuração química',table(['Canal','Produto','Conexão','Câmara','Dosagem','Unidade','Calibração','Retardo (s)','Situação',...(financial()?['R$/kg','Por carga','Por tonelada','Participação']:[])],
     cr.rows.map(x=>{const c=x.channel;return [c.channel,esc(c.product||c.code),fmt(c.connection),fmt(c.chamber),fmt(c.dose),esc(c.unit||'—'),fmt(c.calibration),fmt(c.delay),
       c.active===false||c.dose===0?'Inativo':c.dose==null?'Pendente':'Ativo',...(financial()?[x.reason?esc(x.reason):money(x.perKg,5),
       esc(x.quantityLoad==null?'—':fmt(x.quantityLoad)+' '+x.unit)+' · '+money(x.perLoad),esc(x.quantityTon==null?'—':fmt(x.quantityTon)+' '+x.unit)+' · '+money(x.perKg==null?null:x.perKg*1000),
       cr.perKg&&x.perKg!=null?fmt(100*x.perKg/cr.perKg)+'%':'—']:[])];})),true)}
     ${financial()?block('Custos e economia estimada',pairs([['Químico por kg',money(cr.perKg,5)],['Químico por carga',money(cr.perLoad)],['Químico por tonelada',money(cr.perTon)],
     ['Água por kg',money(wr.cost,5)],['Água por carga',money(wr.cost==null||r.load==null?null:wr.cost*r.load)],['Água por tonelada',money(wr.cost==null?null:wr.cost*1000)],
     ['Custo químico + água por kg',money(cr.perKg==null||wr.cost==null?null:wr.cost+cr.perKg,5)],['Economia de reúso por kg',money(wr.savings,5)]]),true):''}
     ${auditor()?block('Evidências e fotografias',btn('Anexar foto','attach',r.program)+
       table(['Foto','Câmara','Data'],photo.map(e=>[btn(e.filename,'photo',e.id),fmt(e.chamber),day(e.created_at)]))+
       '<p>Referências do arquivo original</p><ul>'+(r.evidenceReferences??[]).map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>'):''}`);
  }
  function editRecipe(row) {
    const r=row?.payload??{equipment:'CLM',status:'Em revisão',channels:Array.from({length:12},(_,i)=>({channel:i+1})),chambers:[1,2,3,9,10,11].map(chamber=>({chamber,valves:[],drains:[]}))};
    const gf=[['name','Nome'],['equipment','Equipamento'],['washType','Tipo de lavagem'],['washMode','Modo'],['pressure','Pressão de pressagem'],['cycleUnit','Unidade do ciclo']];
    const gn=[['cycle','Tempo de ciclo'],['load','Carga referência (kg)'],['minLoad','Capacidade mínima (kg)'],['maxLoad','Capacidade máxima (kg)']];
    const channels=[['connection','Conexão'],['chamber','Câmara efetiva'],['dose','Dosagem'],['calibration','Calibração'],['delay','Retardo químico (s)']];
    const chambers=[['waterDelay','Atraso da água (s)'],['additions','Número de adições'],['interval','Intervalo (s)'],['temperature','Temperatura (°C)'],['minLevel','Nível para aquecimento (mm)']];
    const valveKeys=[['ratio','L/kg'],['min','Mínimo (L)'],['max','Máximo (L)']];
    const available=[...new Set(prices().map(p=>p.code))];
    const hydraulicRows=Array.from({length:11},(_,i)=>r.chambers.find(c=>c.chamber===i+1)??{chamber:i+1,valves:[],drains:[]});
    const placeholders=(rows,n)=>[...rows,...Array.from({length:Math.max(0,n-rows.length)},()=>({}))];
    const renderValve=(v,k)=>`<div class="wr-form">${field(k+'label','Válvula',v.label)}
      ${dropdown(k+'source','Origem',[['','Pendente'],['nova','Água nova'],['tanque1','Tanque 1'],['tanque2','Tanque 2']],v.source)}
      ${valveKeys.map(([key,label])=>numField(k+key,label,v[key])).join('')}</div>`;
    modal(row?'Aprovar versão · '+r.name:'Nova receita',`<div class="wr-form">${field('program','Programa',row?.item,'text',row?'readonly':'required pattern="[0-9]{2}"')}
      ${gf.map(([k,l])=>field(k,l,r[k],'text',['name','equipment'].includes(k)?'required':'')).join('')}${gn.map(([k,l])=>numField(k,l,r[k])).join('')}
      ${dropdown('status','Situação',['Em revisão','Ativa','Inativa'],r.status)}${field('effectiveDate','Início da vigência',today(),'date','required max="'+today()+'"')}
      ${numField('principal','Atraso da lavagem principal (s)',r.mainWash?.waterDelay)}
      ${numField('principalTemp','Temperatura adicional da lavagem principal (°C)',r.mainWash?.temperature)}</div>
      <label class="wr-check"><input type="checkbox" name="investigate" ${r.investigate?'checked':''}> Investigar referência dos temporizadores da lavagem principal</label>
      <label class="wr-check"><input type="checkbox" name="waterComplete" ${r.waterComplete?'checked':''}> Configuração hidráulica conferida e completa</label>
      <label class="wr-check"><input type="checkbox" name="channelsComplete" ${r.channelsComplete?'checked':''}> Todos os canais identificados para cálculo</label>
      ${block('Editar câmaras',hydraulicRows.map((c,i)=>{
        const prefix='w'+i+'_';
        return block('Câmara '+c.chamber,`<div class="wr-form">${chambers.map(([k,l])=>numField(prefix+k,l,c[k])).join('')}</div>
          ${placeholders(c.valves,3).map((v,j)=>renderValve(v,prefix+'v'+j+'_')).join('')}
          ${placeholders(c.drains??[],2).map((d,j)=>`<div class="wr-form">${field(prefix+'d'+j+'dest','Destino da drenagem',d.dest)}
          ${numField(prefix+'d'+j+'delay','Atraso da drenagem (s)',d.delay)}${numField(prefix+'d'+j+'duration','Tempo da drenagem (s)',d.duration)}</div>`).join('')}`);
      }).join(''))}
      ${block('Editar canais químicos',r.channels.map((c,i)=>{
        const prefix='c'+i+'_';
        return block('Canal '+c.channel+' · '+(c.code||'Sem produto'),`<div class="wr-form">${field(prefix+'code','Código no CLM',c.code)}
         ${dropdown(prefix+'product','Saneante vinculado',[['','Usar código CLM'],...new Set([...available,...(c.product?[c.product]:[])])],c.product)}
         ${channels.map(([k,l])=>numField(prefix+k,l,c[k],k==='chamber'?'max="11"':'')).join('')}
         ${dropdown(prefix+'unit','Unidade confirmada',[['','Pendente'],'g/kg','ml/kg'],c.unit)}
         <label class="wr-check"><input name="${prefix}disabled" type="checkbox" ${c.active===false?'checked':''}> Desativar canal</label></div>`);
      }).join(''))}
      ${reasonField()}`,async fd=>{
      const payload={...r,...strings(fd,['program','name','equipment','washType','washMode','pressure','cycleUnit','status','effectiveDate']),
        ...numbers(fd,gn.map(([key])=>key)),investigate:fd.has('investigate'),waterComplete:fd.has('waterComplete'),channelsComplete:fd.has('channelsComplete'),
        mainWash:{...r.mainWash,waterDelay:number(fd.get('principal')),temperature:number(fd.get('principalTemp'))}};
      if (payload.minLoad!=null && payload.maxLoad!=null && payload.minLoad>payload.maxLoad) throw Error('Capacidade mínima maior que a capacidade máxima.');
      payload.chambers=hydraulicRows.map((c,i)=>{
        const prefix='w'+i+'_',read=k=>fd.get(prefix+k);
        const next={...c,valves:[],drains:[]};
        for(const [key] of chambers)next[key]=number(read(key));
        if(next.additions!=null&&!Number.isInteger(next.additions))throw Error('O número de adições deve ser inteiro.');
        for(let j=0;j<Math.max(c.valves.length,3);j++){
          const label=read('v'+j+'_label').trim(),source=read('v'+j+'_source');
          const v={label,source};
          for(const [key] of valveKeys)v[key]=number(read('v'+j+'_'+key));
          if(v.min!=null&&v.max!=null&&v.min>v.max)throw Error('Volume mínimo maior que o máximo na câmara '+c.chamber+'.');
          if(label||source||v.ratio!=null)next.valves.push(v);
        }
        for(let j=0;j<Math.max(c.drains?.length??0,2);j++){
          const dest=read('d'+j+'dest').trim(),delay=number(read('d'+j+'delay')),duration=number(read('d'+j+'duration'));
          if(dest||delay!=null||duration!=null)next.drains.push({dest,delay,duration});
        }
        return next;
      });
      payload.channels=r.channels.map((c,i)=>{
        const prefix='c'+i+'_';
        const next={...c,code:fd.get(prefix+'code').trim(),unit:fd.get(prefix+'unit')||null,product:fd.get(prefix+'product')||null,active:!fd.has(prefix+'disabled')};
        for(const [key] of channels)next[key]=number(fd.get(prefix+key));
        if(next.active===false&&next.dose!==0)throw Error('O canal inativo precisa ter dosagem zero.');
        if(next.dose!=null&&next.dose>0&&!next.code&&!next.product)throw Error('Identifique o saneante no canal '+next.channel+'.');
        if(next.chamber!=null&&(!Number.isInteger(next.chamber)||next.chamber<1))throw Error('Informe uma câmara inteira entre 1 e 11.');
        return next;
      });
      await saveVersion('recipe',payload.program,row?.version??0,payload,fd.get('reason'));
    },'Aprovar nova versão');
  }
  function editPrice(row) {
    const p=row?.payload??{};
    const names=[['code','Código interno'],['equipmentCode','Código no CLM'],['name','Nome comercial'],['manufacturer','Fabricante'],['supplier','Fornecedor'],['order','Pedido de compra'],['invoice','Nota fiscal'],['approval','Homologação']];
    modal('Preço de saneante',`<p class="wr-muted">Uma nova vigência preserva os preços anteriores.</p><div class="wr-form">
      ${names.map(([k,l])=>field(k,l,p[k],'text',['code','name'].includes(k)?'required maxlength="60"':'')).join('')}
      ${numField('amount','Valor da embalagem (R$)',p.amount,'required')}${numField('pack','Quantidade da embalagem',p.pack,'required')}
      ${dropdown('unit','Unidade de aquisição',['kg','L'],p.unit||'kg')}${numField('density','Densidade (kg/L)',p.density)}
      ${field('validFrom','Vigência',p.validFrom||state.date,'date','required')}
      ${field('ficha','Link da ficha técnica',p.ficha,'url')}${field('fds','Link da FDS',p.fds,'url')}${reasonField()}</div>`,async fd=>{
      const data={...strings(fd,[...names.map(x=>x[0]),'unit','validFrom','ficha','fds']),...numbers(fd,['amount','pack','density'])};
      if(!data.pack)throw Error('Informe a quantidade da embalagem maior que zero.');
      const key=data.code+'@'+data.validFrom;
      const existing=get(latest(state.items,'price'),key);
      if(existing&&row?.item!==key)throw Error('Esse código já possui preço nessa vigência. Abra o registro correspondente para corrigir.');
      await saveVersion('price',key,existing?.version??0,data,fd.get('reason'));
    });
  }
  function editRates() {
    const row=get(latest(state.items,'rates'),'geral');
    modal('Tarifas de água',`<div class="wr-form">${rateFields.map(([k,l])=>numField(k,l,row?.payload[k],k==='effluentRatio'?'max="1"':'')).join('')}${reasonField()}</div>`,
      async fd=>saveVersion('rates','geral',row?.version??0,numbers(fd,rateFields.map(([key])=>key)),fd.get('reason')));
  }
  function editAudit(key) {
    const row=get(reviews(),key), review=row?.payload??{}, program=key.split('-')[0];
    modal('Acompanhamento da correção',`<div class="wr-form">${field('owner','Responsável',review.owner)}${field('due','Prazo',review.due,'date')}
    ${dropdown('status','Situação',['Em investigação','Pendente','Programada','Corrigida'],review.status)}
    ${dropdown('evidenceId','Evidência',[['','Selecione'],...state.evidence.filter(x=>x.program===program).map(x=>[x.id,x.filename])],review.evidenceId)}
    ${field('notes','Observações',review.notes)}${reasonField()}</div>`,
    async fd=>saveVersion('audit',key,row?.version??0,{program,...strings(fd,['owner','due','status','evidenceId','notes'])},fd.get('reason')));
  }
  function editMargin() {
    const row=get(reviews(),'margem');
    modal('Margem interna sugerida',numField('margin','Segundos após o início da água',margin(),'required')+reasonField(),
      async fd=>saveVersion('audit','margem',row?.version??0,{program:recipeRows()[0]?.item,margin:number(fd.get('margin'))},fd.get('reason')));
  }
  function attach(program) {
    modal('Anexar evidência ao programa '+program,`<div class="wr-form">${numField('chamber','Câmara (opcional)',null,'min="1" max="11"')}
     ${field('file','Fotografia JPEG, PNG ou WebP','','file','required accept="image/jpeg,image/png,image/webp"')}</div>`,async fd=>{
      const file=fd.get('file');
      if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>2000000)throw Error('Escolha uma imagem aceita de até 2 MB.');
      const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);});
      await rpc('wash_add_evidence',{...scope(),p_program:program,p_chamber:number(fd.get('chamber')),p_filename:file.name,p_data:data});
    });
  }
  async function photo(id) {
    const e=state.evidence.find(x=>x.id===id);
    if(!e)return;
    const data=await rpc('wash_get_evidence',{...scope(),p_id:id});
    if(!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(data||''))throw Error('Fotografia indisponível.');
    modal(e.filename,`<img class="wr-photo" src="${data}" alt="Evidência do programa ${e.program}">`);
  }
  const productionFields=[['loads','Quantidade de cargas'],['weight','Peso processado (kg)'],['waterActual','Água realizada (L)'],['costActual','Custo realizado (R$)']];
  function forecast(row,date,values,rateData=rates()) {
    const {weight,loads}=values;
    const r=row.payload;
    const h=hydraulic(r,rateData,loads>0?weight/loads:null);
    const c=costs(r,prices(),date);
    const calc=(x,y)=>x==null||y==null?null:x*y;
    const costWater=calc(h.cost,weight),costChemical=calc(c.perKg,weight);
    return { ...values,date,program:row.item,equipment:r.equipment,recipeVersion:row.version,
      waterForecast:calc(h.load,loads),costChemical,costWater,costForecast:costChemical==null||costWater==null?null:costChemical+costWater,
      chemicalForecast:c.rows.filter(x=>!x.excluded).map(x=>({code:x.channel.product||x.channel.code,unit:x.unit,quantity:calc(x.quantityTon==null?null:x.quantityTon/1000,weight)}))};
  }
  function rowAt(program,date) {
    return state.items.filter(r=>r.kind==='recipe'&&r.item===program&&(r.payload.effectiveDate??r.changedAt.slice(0,10))<=date)
      .sort((a,b)=>(b.payload.effectiveDate??b.changedAt).localeCompare(a.payload.effectiveDate??a.changedAt)||b.version-a.version)[0];
  }
  function rateAt(date) {
    return state.items.filter(r=>r.kind==='rates'&&r.changedAt.slice(0,10)<=date).at(-1)?.payload??{};
  }
  function log(row) {
    const p=row?.payload??{};
    const edit=manage(), chemicalActual=(p.chemicalActual??'');
    if(!edit&&row) {
      modal('Produção · '+day(p.date),`<p>Programa ${esc(p.program)} · versão ${p.recipeVersion} · ${fmt(p.weight)} kg</p>`+
        table(['Saneante','Consumo previsto','Unidade'],(p.chemicalForecast??[]).map(x=>[esc(x.code),fmt(x.quantity),esc(x.unit)]))+
        `<p>Consumo químico medido</p><pre>${esc(chemicalActual)}</pre>`);
      return;
    }
    modal('Registrar produção',`<div class="wr-form">${field('date','Data',p.date||today(),'date','required')}
      ${dropdown('program','Programa',recipeRows().map(r=>[r.item,r.item+' · '+r.payload.name]),p.program)}
      ${productionFields.map(([k,l])=>numField(k,l,p[k],['loads','weight'].includes(k)?'required':'')).join('')}
      ${field('chemicalActual','Consumo químico medido por saneante (com unidade)',chemicalActual)}${reasonField()}</div>`,async fd=>{
        const {date,program}=strings(fd,['date','program']), values=numbers(fd,productionFields.map(([key])=>key));
        if(!values.weight||!values.loads||!Number.isInteger(values.loads))throw Error('Informe o peso e um número inteiro de cargas maior que zero.');
        const source=rowAt(program,date);
        if(!source)throw Error('A receita não tem versão vigente na data informada.');
        const sameBase=row&&p.date===date&&p.program===program&&p.weight===values.weight&&p.loads===values.loads;
        const data=sameBase?{...p,...values}:forecast(source,date,values,rateAt(date));
        data.chemicalActual=fd.get('chemicalActual').trim();
        await saveVersion('production',row?.item??crypto.randomUUID(),row?.version??0,data,fd.get('reason'));
      });
  }
  function compare() {
    const options=recipeRows().map(row=>[row.item,row.item+' · '+row.payload.name]);
    modal('Comparar receitas',`<div class="wr-form">${dropdown('a','Receita A',options,options[0]?.[0])}
      ${dropdown('b','Receita B',options,options[1]?.[0])}</div><div data-compare></div>`);
    const draw=()=>{
      const fd=new FormData(dialog.querySelector('form'));
      const a=recipe(fd.get('a')),b=recipe(fd.get('b'));
      if(!a||!b)return;
      const rows=changes(a.payload,b.payload).filter(x=>!/source|evidence|program|name/i.test(x.path));
      dialog.querySelector('[data-compare]').innerHTML=table(['Parâmetro',esc(a.payload.name),esc(b.payload.name)],rows.map(x=>[esc(labelPath(x.path,a.payload,b.payload)),esc(x.before??'—'),esc(x.after??'—')]));
    };
    dialog.querySelectorAll('select').forEach(x=>x.addEventListener('change',draw));
    draw();
  }
  function labelPath(path,before,after) {
    const [group,index,field]=path.split('.');
    const subject=after?.[group]?.[index]??before?.[group]?.[index];
    const prefix=group==='chambers'&&subject?.chamber?'Câmara '+subject.chamber:group==='channels'&&subject?.channel?'Canal '+subject.channel+' · '+(subject.code??''):null;
    const terms={waterDelay:'Atraso da água (s)',delay:'Retardo químico (s)',dose:'Dosagem',connection:'Conexão',chamber:'Câmara',calibration:'Calibração',unit:'Unidade',temperature:'Temperatura',load:'Carga'};
    return prefix?prefix+' / '+(terms[field]||path.split('.').slice(2).join('.')):terms[group]||path;
  }
  function version(key) {
    const [kind,item,v]=JSON.parse(key);
    const row=state.items.find(x=>x.kind===kind&&x.item===item&&x.version===v);
    if(!row)return;
    const earlier=state.items.filter(x=>x.kind===kind&&x.item===item&&x.version<row.version);
    modal(kindName[kind]+' · '+item+' · v'+row.version,`<p>${esc(row.justification)}</p>
      ${earlier.length?dropdown('previous','Comparar com versão',earlier.map(x=>[x.version,'Versão '+x.version]),earlier.at(-1).version):''}<div data-version></div>`);
    function renderDiff(){
      const old=earlier.find(x=>x.version===Number(dialog.querySelector('[name=previous]')?.value));
      const items=changes(old?.payload,row.payload).filter(x=>!/source|evidenceReferences/i.test(x.path));
      let impact='';
      if(financial()&&kind==='recipe'&&old){
        const date=row.payload.effectiveDate??row.changedAt.slice(0,10);
        const a=costs(old.payload,prices(),date).perTon,b=costs(row.payload,prices(),date).perTon;
        impact=`<p>Impacto químico estimado a preços da mesma data ${a==null||b==null?'· base incompleta':'· '+money(b-a)+'/t'}</p>`;
      }
      dialog.querySelector('[data-version]').innerHTML=impact+
       table(['Parâmetro','Valor anterior','Valor atualizado'],items.map(x=>[esc(labelPath(x.path,old?.payload,row.payload)),esc(x.before??'—'),esc(x.after??'—')]));
    }
    dialog.querySelector('[name=previous]')?.addEventListener('change',renderDiff);
    renderDiff();
  }
  function exportRecipes() {
    if(!window.XLSX)throw Error('O exportador Excel do portal está indisponível.');
    const rows=filteredRecipes().map(({row,wr,cr})=>({
      'Programa':row.item,'Receita':row.payload.name,'Ciclo':row.payload.cycle,'Unidade do ciclo':row.payload.cycleUnit,
      'Água nova L/kg':wr.fresh,'Reúso L/kg':wr.reused,...(financial()?{'Custo químico R$/kg':cr.perKg,'Custo químico R$/t':cr.perTon}:{}),
      'Auditoria':status(row),'Atualização':day(row.changedAt)
    }));
    const workbook=window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(workbook,window.XLSX.utils.json_to_sheet(rows),'Receitas');
    window.XLSX.writeFile(workbook,'GAO_Receitas_de_Lavagem.xlsx');
  }
  function importProduction() {
    const xlsx=window.XLSX;
    if(!xlsx)throw Error('O importador Excel do portal está indisponível.');
    modal('Importar produção',`<p>Use as colunas <strong>Data, Programa, Cargas, Peso kg, Água L, Custo R$, Químicos, ID</strong>. Informe Data como AAAA-MM-DD e use um ID único por linha para permitir nova tentativa.</p>
       ${field('file','Planilha','','file','required accept=".xlsx,.csv"')}${reasonField()}`,async fd=>{
      const file=fd.get('file');
      const workbook=xlsx.read(await file.arrayBuffer(),{type:'array',raw:true});
      const rows=xlsx.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]],{raw:false,defval:''});
      if(!rows.length||rows.length>250)throw Error('Informe entre 1 e 250 linhas por arquivo.');
      const ids=new Set();
      const staged=rows.map((row,i)=>{
        const date=String(row.Data??'').trim(),program=String(row.Programa??'').trim().padStart(2,'0'),key='import:'+String(row.ID??'').trim();
        const loads=number(row.Cargas),weight=number(row['Peso kg']);
        const source=/^\d{4}-\d{2}-\d{2}$/.test(date)?rowAt(program,date):null;
        if(!source||!loads||!Number.isInteger(loads)||!weight||key.length<8||key.length>120||ids.has(key))throw Error('Confira a data, a versão da receita, as cargas, o peso e o ID na linha '+(i+2)+'.');
        ids.add(key);
        const values={loads,weight,waterActual:number(row['Água L']),costActual:number(row['Custo R$']),chemicalActual:String(row['Químicos']??'')};
        const existing=get(production(),key);
        if(existing&&[date,program,...Object.values(values)].some((v,j)=>v!==[existing.payload.date,existing.payload.program,...Object.keys(values).map(k=>existing.payload[k])][j]))
          throw Error('O ID '+key.slice(7)+' já existe com dados diferentes.');
        return {key,exists:!!existing,data:forecast(source,date,values,rateAt(date))};
      });
      try {
        for(const x of staged.filter(x=>!x.exists))await saveVersion('production',x.key,0,x.data,fd.get('reason'));
      } catch(e) {
        await refresh();throw Error(message(e)+' Registros já salvos serão reconhecidos pelo ID ao repetir a importação.');
      }
    },'Importar registros');
  }
  function setTab(tab) {
    if(visible(tab)){state.tab=tab;render();}
  }
  const handlers={
    tab:setTab,historyDate:value=>{state.date=value;setTab(auditor()?'history':'prices');},recipe:key=>viewRecipe(recipe(key)),edit:key=>editRecipe(recipe(key)),price:key=>editPrice(get(latest(state.items,'price'),key)),
    review:editAudit,rates:editRates,margin:editMargin,attach,photo,log:key=>log(get(production(),key)),version,compare,
    close:()=>dialog.close(),export:exportRecipes,print:()=>window.print(),import:importProduction,
    sort:key=>{state.desc=state.sort===key?!state.desc:false;state.sort=key;render();},
    kpi:key=>{if(tabs.some(([tab])=>tab===key)){state.filter='';setTab(key);}else if(recipe(key)){viewRecipe(recipe(key));}else{state.filter=key;setTab('recipes');}},
    period:key=>{state.period=key;render();},
    periodBack:()=>{const p=state.period;state.period=p.length===10?isoWeek(p):p.includes('-W')?production().find(x=>isoWeek(x.payload.date)===p)?.payload.date.slice(0,7)??'':'';render();},
    tv:()=>{if(document.fullscreenElement){return document.exitFullscreen();}return panel.requestFullscreen();}
  };
  const onClick=event=>{
    const button=event.target.closest('[data-wr]');
    if(!button)return;
    Promise.resolve().then(()=>handlers[button.dataset.wr]?.(button.dataset.value)).catch(showError);
  };
  dialog.addEventListener('click',onClick);
  panel.addEventListener('click',onClick);
  panel.addEventListener('change',async event=>{
    const key=event.target.dataset.filter;
    if(!key){
      if(event.target.name==='simProgram'){state.simProgram=event.target.value;state.simChannel='';render();}
      return;
    }
    state[key]=event.target.value;notice='';
    if(key==='year')state.period='';
    if(key==='unit') {
      state.items=[];state.evidence=[];render();
      try{await refresh();}catch(e){showError(e);}
    } else render();
  });
  panel.addEventListener('submit',event=>{if(event.target.matches('[data-sim]')){event.preventDefault();simulateResult(event.target);}});
  try{
    state.units=await rpc('wash_units');
    state.unit=(state.units.find(u=>u.name==='GAO LAVANDERIA')||state.units[0])?.id??'';
    if(state.unit)await refresh();
    else render();
  }catch(e){showError(e);}
}
