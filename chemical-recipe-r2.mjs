import {mountBathChecklist} from './chemical-bath-checklist-v1.mjs?v=1';
import {esc} from './chemical-analysis-rules-v1.mjs?v=3';

const steps=[
  ['initial','Enxágue inicial'],['wash','Lavagem'],
  ['bleachStart','Alvejamento · início'],['bleachMiddle','Alvejamento · meio'],['bleachEnd','Alvejamento · fim'],
  ['rinse','Enxágue final'],['finish','Acabamento / neutralização']
];
const analytes=[['ph','pH'],['alk','Alcalinidade livre (ppm)'],['oxygen','O₂ livre (ppm)']];
const types={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
const dateTime=value=>value?value.slice(0,10).split('-').reverse().join('/')+' '+value.slice(11,19):'—';
const sessionTime=value=>new Date(value).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'});
const brl=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const number=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:4});
const resultLabels={open:'Em coleta',completed:'Êxito da coleta',interrupted:'Deserção / interrupção'};
const options=(rows,value)=>rows.map(([id,label])=>'<option value="'+esc(id)+'"'+(id===value?' selected':'')+'>'+esc(label)+'</option>').join('');
const text=(label,name,value='',attrs='')=>`<label>${label}<input name="${name}" value="${esc(value??'')}" ${attrs}></label>`;
const shirt='<svg viewBox="0 0 600 520" aria-hidden="true"><path d="M190 42 L250 20 Q300 82 350 20 L410 42 L550 145 L478 240 L418 202 L418 480 L182 480 L182 202 L122 240 L50 145 Z" fill="#e8f4eb" stroke="#6c9a7e" stroke-width="5"/><path d="M250 20 Q300 115 350 20" fill="none" stroke="#93b49e" stroke-width="5"/></svg>';

export function decimal(value,label,max=Infinity,min=0){
  const clean=String(value??'').trim();
  if(!clean)return null;
  if(!/^-?\d+(?:[.,]\d+)?$/.test(clean))throw Error(label+' deve ser um número.');
  const n=Number(clean.replace(',','.'));
  if(!Number.isFinite(n)||n<min||n>max)throw Error(label+' fora dos limites do campo.');
  return n;
}

export function captureRecipe(form,previous,status){
  const values=new FormData(form);
  const field=key=>String(values.get(key)??'').trim();
  const points={};
  for(const [id,label] of steps){
    const skip=field(id+'_skip');
    const method=field(id+'_method');
    const point={skip,method,dilution:field(id+'_dilution'),location:field(id+'_location'),
      temperature:decimal(field(id+'_temperature'),label+' · temperatura',Infinity,-273.15),
      elapsed:decimal(field(id+'_elapsed'),label+' · minutos desde a abertura')};
    if(!skip){
      for(const [key,name] of analytes){
        const prefix=id+'_'+key;
        const value=decimal(field(prefix),label+' · '+name,key==='ph'?14:Infinity);
        const na=values.has(prefix+'_na');
        const reason=field(prefix+'_reason');
        if(na&&(!reason||value!==null))throw Error(label+' · '+name+' N/A exige motivo e leitura em branco.');
        if(value!==null&&!method)throw Error(label+' · informe o método.');
        point[key]={value,na,reason};
      }
    } else if(analytes.some(([key])=>field(id+'_'+key)))throw Error(label+' · retire as leituras ou o motivo de etapa N/A.');
    points[id]=point;
  }
  const cloth={ph:decimal(field('cloth_ph'),'pH final',14),sample:field('cloth_sample'),method:field('cloth_method')};
  const reason=field('interruption');
  if(status==='interrupted'&&!reason)throw Error('Informe o motivo da interrupção.');
  if(status==='completed'&&(cloth.ph===null||!cloth.sample||!cloth.method))throw Error('Informe pH final, amostra da roupa e método.');
  return {...previous,points,cloth,reason};
}

function washer([id,label],values){
  return `<section class="r2-washer" aria-label="${label}">
    <header><span class="r2-dial" aria-hidden="true"></span><h3>${label}</h3></header>
    <div class="r2-drum">
      <p class="r2-reference">Referência técnica pendente de homologação</p>
      <div class="r2-grid">${analytes.map(([key,name])=>{
        const prefix=id+'_'+key;
        const result=values[key]||{};
        return '<div>'+text(name,prefix,result.value,'inputmode="decimal" maxlength="20"')+
          `<label class="r2-check"><input type="checkbox" name="${prefix}_na"${result.na?' checked':''}> N/A</label>`+
          text('Motivo do N/A',prefix+'_reason',result.reason,'maxlength="250"')+'</div>';
      }).join('')}</div>
      <div class="r2-grid">${text('Ponto / câmara',id+'_location',values.location,'maxlength="150"')}
      ${text('Método / base do ensaio',id+'_method',values.method,'maxlength="300"')}
      ${text('Diluição',id+'_dilution',values.dilution,'maxlength="150"')}
      ${text('Temperatura medida (°C)',id+'_temperature',values.temperature,'inputmode="decimal"')}
      ${text('Minutos desde a abertura',id+'_elapsed',values.elapsed,'inputmode="decimal"')}
      ${text('Justificativa se toda a etapa for N/A',id+'_skip',values.skip,'maxlength="300"')}</div>
    </div></section>`;
}

function lmsTable(program){
  const columns=[
    ['etapa','Etapa'],['operacao_literal','Operação'],['temperatura_cadastrada_C','Temperatura cadastrada (°C)'],
    ['nivel_literal','Level'],['entradas_literal','Inlets'],['tempo_etapa_min','Tempo (min)'],
    ['sinais_detergentes_literal','Detergents'],['acao_posterior','Ação posterior'],
    ['valvula_dreno_literal','Válvula de dreno'],['tempo_acao_posterior_min','Tempo da ação (min)']
  ];
  return `<p>${esc(program.modelo_relatorio)} · Páginas ${esc(program.paginas.join(', '))}</p><div class="r2-table"><table>
  <thead><tr>${columns.map(([,label])=>'<th>'+label+'</th>').join('')}</tr></thead>
  <tbody>${program.etapas.map(stage=>'<tr>'+columns.map(([key])=>'<td>'+esc(stage[key]??'—')+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`;
}

export async function mountRecipeR2(host,{units,backend,canExecute,canReview,actor,responsible}){
  if(!units.length){
    host.textContent='A base de cargas está disponível para perfis autorizados na unidade GAO LAVANDERIA.';
    return;
  }
  host.innerHTML=`<div class="r2-head"><h2>Receitas e análises no desenho</h2><p>Uma sessão por carga. A referência histórica de cargas vai até 11/12/2026.</p></div>
  <div class="r2-grid">
    <label>Unidade<select id="r2-unit">${options(units.map(u=>[u.id,u.name]))}</select></label>
    <label>Equipamento<select id="r2-equipment"><option>Túnel</option><option>Extratoras</option></select></label>
    <label>Capacidade<select id="r2-capacity"><option value="">Todas</option><option value="140">140 kg</option><option value="180">180 kg</option></select></label>
    <label>Máquina<select id="r2-machine"></select></label>
    <label>Receita<select id="r2-recipe"></select></label>
    <label>Semana ISO<select id="r2-week"></select></label>
    <label>Carga<select id="r2-load"></select></label>
  </div>
  <div id="r2-load-info"></div><p id="r2-message" role="status" aria-live="polite"></p>
  <div class="r2-actions"><button type="button" class="primary" id="r2-open">Iniciar / reabrir coleta</button></div>
  <div id="r2-session"></div><details class="r2-panel" id="r2-checklist" hidden></details>
  <details class="r2-panel" id="r2-lms"><summary>Consultar programas de água e dreno do LMS</summary>
    <p>44 programas e 316 etapas transcritas de 49 páginas. Grupos documentais separados das receitas químicas. A versão instalada em cada máquina está pendente de validação.</p>
    <p>Level, Inlets, válvulas e sinais permanecem como no documento. Level não representa litros e sinal em segundos não representa dose.</p>
    <label>Programa documental<select id="r2-lms-program"></select></label><div id="r2-lms-detail"></div>
  </details>
  <dialog id="r2-image"><img alt="Evidência do pH final da roupa"><form method="dialog"><button>Fechar imagem</button></form></dialog>`;
  const get=id=>host.querySelector('#r2-'+id);
  const value=id=>get(id).value;
  const message=msg=>get('message').textContent=msg;
  let catalog=[],recipe,session,photo,photoURL,loading=false,pendingRequest=null,lms;
  const checklist=get('checklist');
  const refreshChecklist=backend.checklist?mountBathChecklist(checklist,{
    context:()=>({unit:value('unit'),machine:value('machine'),responsible}),
    backend:backend.checklist,canWrite:canExecute(actor)
  }):null;
  checklist.hidden=!refreshChecklist;
  const reference=(key,week=null)=>backend.reference(value('unit'),key,week);
  const resetPhoto=()=>{if(photoURL)URL.revokeObjectURL(photoURL);photoURL=null;photo=null;};
  const editable=()=>session?.status==='open'&&canExecute(session.created_by);
  const disableFilters=disabled=>{for(const id of ['unit','equipment','capacity','machine','recipe','week','load'])
    get(id).disabled=disabled||(id==='capacity'&&value('equipment')==='Túnel');};

  async function run(work){
    if(loading)return;
    loading=true;host.setAttribute('aria-busy','true');message('Carregando…');
    const buttons=[...host.querySelectorAll('button')].filter(b=>!b.disabled);
    buttons.forEach(b=>b.disabled=true);
    disableFilters(true);
    try{await work();if(get('message').textContent==='Carregando…')message('');}
    catch(error){message(error.message);}
    finally{
      loading=false;host.removeAttribute('aria-busy');buttons.forEach(b=>b.disabled=false);
      disableFilters(Boolean(session));get('open').disabled=!value('load')||Boolean(session);
    }
  }
  function showLoad(){
    const load=recipe?.loads.find(row=>row.id===value('load'));
    const weight=load?.weight>0?number.format(load.weight)+' kg'+(recipe.source==='LavNet'?' nominais':' registrados'):'Sem peso válido';
    const cost=load?.weight>0&&recipe?.cost!=null?brl.format(load.weight*recipe.cost):'Sem base de custo por carga';
    const positiveDose=recipe?.phases.some(phase=>phase.products.some(product=>product.dose>0));
    get('load-info').innerHTML=`<div class="r2-summary"><div><span>Origem da carga</span><strong>${load?esc(recipe.source+' · '+load.id):'Sem carga compatível'}</strong><small>${load?dateTime(load.date):'Histórico até 11/12/2026'}</small></div>
    <div><span>Peso da carga selecionada</span><strong>${weight}</strong><small>${recipe?.source==='LavNet'?'Peso nominal informado pelo LavNet':'Vision · peso individual registrado'}</small></div>
    <div><span>Custo de referência desta lavagem</span><strong>${cost}</strong><small>Fórmula atual × peso da carga · fora dos totais históricos</small></div></div>
    <details class="r2-panel"><summary>Dosagens, densidades e concentração prevista</summary>
    <p>Previsão em ppm pendente. Faltam volume efetivo por banho, teor ativo identificado por produto/lote e vínculo homologado da dose ao banho. Concentração teórica adicionada e residual livre são medições distintas.</p>
    ${positiveDose?recipe.phases.map((phase,index)=>`<p><strong>${phase.number==null?'Canais cadastrados':'Fase '+esc(phase.number)}</strong></p><div class="r2-table"><table><thead><tr><th>Produto / canal</th><th>Dosagem (ml/kg)</th><th>Densidade (g/ml)</th><th>Fonte da densidade</th></tr></thead><tbody>${phase.products.map(p=>`<tr><td>${esc(p.name)} · ${esc(p.channel)}</td><td>${p.dose==null?'—':number.format(p.dose)}</td><td>${p.density==null?'—':number.format(p.density)}</td><td>${esc(p.densitySource||'Pendente')}</td></tr>`).join('')}</tbody></table></div>`).join(''):'<p>Sem dosagem positiva cadastrada para esta receita.</p>'}
    </details>`;
    get('open').textContent=canExecute(actor)?'Iniciar / reabrir coleta':'Consultar coleta';
  }
  async function loadRecipe(newWeek=false){
    const id=value('recipe');
    recipe=null;get('load').replaceChildren();get('load-info').replaceChildren();
    if(!id)return;
    recipe=await reference(id,newWeek?null:value('week'));
    if(!recipe)throw Error('A receita não está disponível no catálogo privado.');
    if(newWeek)get('week').innerHTML=options(recipe.weeks.map(w=>[w,'Semana de '+dateTime(w).trim()]));
    if(newWeek&&value('week'))recipe=await reference(id,value('week'));
    get('load').innerHTML=options(recipe.loads.map(l=>[l.id,dateTime(l.date)+' · '+l.id+' · '+(l.weight>0?number.format(l.weight)+' kg':'sem peso válido')]));
    showLoad();
  }
  async function chooseEquipment(resetMachine=true){
    const matching=catalog.filter(r=>r.equipment===value('equipment')&&(!r.capacity||!value('capacity')||String(r.capacity)===value('capacity')));
    const machines=[...new Set(matching.map(r=>r.machine))];
    if(resetMachine)get('machine').innerHTML=options(machines.map(n=>[n,n]));
    get('recipe').innerHTML=options(matching.filter(r=>r.machine===value('machine')).map(r=>[r.id,r.number+' · '+r.name]));
    await loadRecipe(true);
    if(refreshChecklist)void refreshChecklist();
  }
  async function loadCatalog(){
    catalog=await reference('catalog');
    if(!catalog.length)throw Error('O catálogo privado R2 ainda não foi carregado neste ambiente.');
    lms=null;get('lms').open=false;get('lms-program').replaceChildren();get('lms-detail').replaceChildren();
    await chooseEquipment();
  }
  function showPhotoButton(url,label){
    const button=document.createElement('button');
    button.type='button';button.className='r2-thumb';button.setAttribute('aria-label',label);
    const image=document.createElement('img');image.alt='pH final da roupa';image.src=url;button.append(image);
    button.onclick=()=>{get('image').querySelector('img').src=url;get('image').showModal();};
    get('photoPreview').append(button);
  }
  function showSavedPhoto(){
    get('photoPreview').replaceChildren();
    if(!session.photo_path)return;
    const button=document.createElement('button');
    button.type='button';
    button.textContent='Ver foto final gravada';
    button.onclick=()=>run(async()=>{
      if(!photoURL)photoURL=URL.createObjectURL(await backend.photo(session.photo_path));
      showPhotoButton(photoURL,'Ampliar foto gravada');
      button.remove();
    });
    get('photoPreview').append(button);
  }
  function showSession(){
    const capture=session.capture??{};
    const bath=capture.points??{};
    const cloth=capture.cloth??{};
    const writable=editable();
    get('session').innerHTML=`<div class="r2-collect"><h3>Coleta da carga ${esc(session.load_id)} · ${resultLabels[session.status]}</h3>
      <p>Abertura ${sessionTime(session.opened_at)} · coletor ${esc(session.created_by===actor?'Seu login':session.created_by)}${session.closed_at?' · encerramento '+sessionTime(session.closed_at):''}</p>
      <p>Roteiro proposto. Confirme os pontos aplicáveis no procedimento da máquina. Justifique etapas N/A. A coleta concluída fica disponível para revisão técnica.</p>
      <form id="r2-form"><fieldset><legend>Medições nos banhos</legend>
      <details open><summary>Enxágue inicial e lavagem</summary><div class="r2-drawings">${steps.slice(0,2).map(step=>washer(step,bath[step[0]]??{})).join('')}</div></details>
      <details><summary>Alvejamento · início, meio e fim</summary><div class="r2-drawings">${steps.slice(2,5).map(step=>washer(step,bath[step[0]]??{})).join('')}</div></details>
      <details><summary>Enxágue final e acabamento</summary><div class="r2-drawings">${steps.slice(5).map(step=>washer(step,bath[step[0]]??{})).join('')}</div></details>
      <section class="r2-cloth">${shirt}<div><h3>pH final da roupa</h3><p>Referência esperada pendente de homologação.</p>
      ${text('pH medido','cloth_ph',cloth.ph,'inputmode="decimal" maxlength="20"')}
      ${text('Identificação da peça / amostra','cloth_sample',cloth.sample,'maxlength="200"')}
      ${text('Método da medição final','cloth_method',cloth.method,'maxlength="250"')}
      ${writable?`<div class="r2-actions"><button type="button" id="r2-photoTake">Tirar foto</button><button type="button" id="r2-photoSelect">Anexar foto</button></div>
      <input id="r2-camera" type="file" capture="environment" accept="image/jpeg,image/png,image/webp" hidden>
      <input id="r2-file" type="file" accept="image/jpeg,image/png,image/webp" hidden>`:''}
      <div class="r2-actions" id="r2-photoPreview"></div></div></section>
      ${text('Motivo da interrupção','interruption',capture.reason,'maxlength="400"')}
      ${writable?`<div class="r2-actions"><button type="button" data-save="open">Salvar coleta</button><button type="button" class="primary" data-save="completed">Concluir coleta</button><button type="button" data-save="interrupted">Registrar interrupção</button></div>`:''}
      </fieldset></form>
      ${session.review?`<p><strong>Parecer técnico</strong> · ${esc(session.review.opinion)} · ${sessionTime(session.review.at)}</p>`:'<p>Revisão técnica pendente.</p>'}
      ${session.status!=='open'&&canReview?`<form id="r2-review"><label>Parecer técnico<textarea name="opinion" maxlength="3000" required></textarea></label><button>Gravar parecer</button></form>`:''}
      <button type="button" id="r2-leave">Voltar à seleção de carga</button></div>`;
    if(!writable) for(const input of get('form').querySelectorAll('input'))input.disabled=true;
    showSavedPhoto();
    if(writable){
      get('photoTake').onclick=()=>get('camera').click();
      get('photoSelect').onclick=()=>get('file').click();
      for(const id of ['camera','file'])get(id).onchange=e=>{
        const file=e.target.files[0];e.target.value='';
        if(!file)return;
        if(!types[file.type]||!file.size||file.size>10485760){message('Use JPG, PNG ou WebP com até 10 MB.');return;}
        resetPhoto();photo={file,path:session.organization_id+'/'+session.id+'/'+crypto.randomUUID()+'.'+types[file.type]};
        photoURL=URL.createObjectURL(file);
        get('photoPreview').replaceChildren();
        showPhotoButton(photoURL,'Ampliar nova foto final');
        const remove=document.createElement('button');remove.type='button';remove.textContent='Remover foto selecionada';
        remove.onclick=()=>{resetPhoto();showSavedPhoto();};
        get('photoPreview').append(remove);message('');
      };
      get('form').onsubmit=e=>e.preventDefault();
      get('form').addEventListener('change',event=>{
        const name=event.target.name?.match(/^(initial|wash|bleachStart|bleachMiddle|bleachEnd|rinse|finish)_(ph|alk|oxygen)(?:_na)?$/);
        if(!name)return;
        const elapsed=get('form').elements[name[1]+'_elapsed'];
        if(!elapsed.value)elapsed.value=Math.max(0,(Date.now()-Date.parse(session.opened_at))/60000).toFixed(1);
      });
      get('form').querySelectorAll('[data-save]').forEach(button=>button.onclick=()=>run(async()=>{
        const status=button.dataset.save;
        const payload=captureRecipe(get('form'),session.capture,status);
        const sameSample=session.capture?.cloth?.sample===payload.cloth.sample;
        const currentPhoto=sameSample?session.photo_path:null;
        if(session.photo_path&&!sameSample&&!photo){
          throw Error('A foto gravada pertence à amostra anterior. Anexe uma foto da nova amostra para continuar.');
        }
        const path=photo?.path||currentPhoto;
        if(path&&(payload.cloth.ph===null||!payload.cloth.sample))throw Error('Informe o pH final e a identificação da amostra para salvar a foto.');
        const fingerprint=JSON.stringify([status,payload,path]);
        if(pendingRequest?.fingerprint!==fingerprint)pendingRequest={fingerprint,id:crypto.randomUUID()};
        // Save the readings first. An interrupted transfer leaves the same session open.
        if(photo&&!photo.uploaded){
          pendingRequest.draftId??=crypto.randomUUID();
          session=await backend.save(session,'open',payload,currentPhoto,pendingRequest.draftId);
          await backend.upload(photo.path,photo.file);
          photo.uploaded=true;
        }
        session=await backend.save(session,status,payload,path,pendingRequest.id);
        pendingRequest=null;resetPhoto();showSession();message('Coleta gravada.');
      }));
    }
    if(get('review'))get('review').onsubmit=e=>{
      e.preventDefault();const opinion=new FormData(e.currentTarget).get('opinion');
      run(async()=>{session=await backend.review(session,opinion);showSession();message('Parecer gravado.');});
    };
    get('leave').onclick=()=>{resetPhoto();session=null;pendingRequest=null;get('session').replaceChildren();disableFilters(false);get('open').disabled=!value('load');message('');};
  }
  get('unit').onchange=()=>run(loadCatalog);
  get('equipment').onchange=get('capacity').onchange=()=>run(chooseEquipment);
  get('machine').onchange=()=>run(()=>chooseEquipment(false));
  get('recipe').onchange=()=>run(()=>loadRecipe(true));
  get('week').onchange=()=>run(()=>loadRecipe(false));
  get('load').onchange=showLoad;
  get('open').onclick=()=>run(async()=>{
    session=await backend.find(value('unit'),recipe.source,value('load'));
    if(!session&&canExecute(actor))session=await backend.open(value('unit'),recipe.id,value('load'));
    if(!session){message('Esta carga ainda não tem coleta gravada.');return;}
    showSession();
  });
  get('lms').ontoggle=()=>{if(get('lms').open&&!lms)run(async()=>{
    lms=await reference('LMS');
    if(!lms)throw Error('Consulta documental indisponível.');
    get('lms-program').innerHTML=options(lms.programas.map((p,i)=>[i,p.capacidade_grupo+' kg · '+p.programa_literal]));
    get('lms-program').onchange=()=>{get('lms-detail').innerHTML=lmsTable(lms.programas[value('lms-program')]);};
    get('lms-program').onchange();
  });};
  get('image').onclose=()=>{get('image').querySelector('img').removeAttribute('src');};
  await run(loadCatalog);
  return resetPhoto;
}
