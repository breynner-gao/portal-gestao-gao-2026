import {validateAnalysisPhotos,persistAnalysisPhotos,uploadRecipePhoto} from './chemical-analysis-photos-v1.mjs?v=2';
import {openReport} from './relave-report-export-v1.mjs?v=2';
import {template} from './chemical-analysis-template-v1.mjs?v=2';
import {PARAMS,TYPES,esc,fmt,numeric,validateSample,validSampleDate,filterSamples,comparableSeries,linearTrend,csvCell} from './chemical-analysis-rules-v1.mjs?v=3';
const BASE='https://aotvwmuddqkqrvadngsn.supabase.co', KEY='sb_publishable_ItinV-uY40ibPEegIcfotw_laEMvH-F';
const ROUTE='/producao/analises-quimicas';
const referenceId='4e139eaa-7808-456a-b271-93fa47683701';
const metadata=['type','date','time','analyst','point','source','purpose','instrument','machine','recipe','batch','stage','load','duration','products','method','calibration','aspect','odor','notes'];
const day=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const dateLabel=d=>d?d.split('-').reverse().join('/'):'Data a informar';
let activeHost;

export async function mount(host,{previewStyles='',launch=false,recipeMount=null}={}){
 const root=host.attachShadow({mode:'open'});
 if(previewStyles){const style=document.createElement('style');style.textContent=previewStyles;root.append(style);}
 else root.innerHTML='<link rel="stylesheet" href="/chemical-analysis-v1.css?v=2">';
 if(!previewStyles){const style=document.createElement('link');style.rel='stylesheet';style.href='/chemical-recipe-r2.css?v=1';root.append(style);}
 const layout=document.createElement('template');layout.innerHTML=template;root.append(layout.content);
 const $=id=>root.getElementById(id);
 let session,org,uid,profile,units=[],samples=[],criteria=[],products=[],photos=[],can={},recipeCleanup;
 let page='painel',selected,formId,expected=0,requestId,saving=false,files=[],draftImages=[],photoCache=new Map(),temporaryUrls=[],evidenceReady=null,payloadFingerprint=null;
 const notify=(message,error=false)=>{$('notice').hidden=!message;$('notice').textContent=message;$('notice').style.color=error?'#a33e44':'';};
 const toast=message=>{$('toast').textContent=message;setTimeout(()=>{$('toast').textContent='';},5000);};
 function token(){return window.GAO_AUTH_SESSION?.access_token||session?.access_token;}
 async function api(path,{method='GET',body,headers={},blob=false}={}){
  const send=()=>fetch(BASE+path,{method,cache:'no-store',signal:AbortSignal.timeout(25000),headers:{apikey:KEY,Authorization:'Bearer '+token(),...(body&&!blob?{'Content-Type':'application/json'}:{}),...headers},...(body?{body:blob?body:JSON.stringify(body)}:{})});
  let response=await send();if(response.status===401&&window.GAO_REFRESH_SESSION){await window.GAO_REFRESH_SESSION();response=await send();}
  const data=await response.json().catch(()=>null);if(!response.ok)throw Error(data?.message||data?.error||'Não foi possível comunicar com o Portal. Seus dados continuam no formulário.');return data;
 }
 async function all(table,query){const result=[];for(let offset=0;;offset+=500){const chunk=await api('/rest/v1/'+table+'?'+new URLSearchParams({...query,limit:500,offset}));result.push(...chunk);if(chunk.length<500)return result;}}
 const rpc=(name,body)=>api('/rest/v1/rpc/'+name,{method:'POST',body});
 const allowed=permission=>can.admin||can[permission];
 const editable=s=>allowed('manage')||allowed('execute')&&s.created_by===uid;
 const unitOptions=()=>units.map(u=>'<option value="'+u.id+'">'+esc(u.name)+'</option>').join('');
 function status(s){const label=s.archived_at?'Amostra arquivada':!s.is_reference&&!validSampleDate(s.payload.date)?'Data inválida · conferir origem':s.assessment;return '<span class="status '+(label==='Fora das faixas cadastradas'?'bad':label==='Dentro das faixas cadastradas'?'ok':'')+'">'+esc(label)+'</span>';}
 function filters(){return {term:$('search').value,type:$('filterType').value,date:$('filterDate').value,until:$('filterUntil').value,unit:$('filterUnit').value,status:$('filterStatus').value};}
 function table(rows){return '<table><thead><tr><th>Amostra / ponto</th><th>Coleta / responsável</th><th>Tipo / unidade</th><th>Avaliação</th><th>Revisão técnica</th><th>Ação</th></tr></thead><tbody>'+rows.map(s=>'<tr><td><b>'+esc(s.payload.source||s.payload.point)+'</b><small>'+esc(s.payload.point||'Ponto a informar')+' · AQ-'+s.id.slice(0,8).toUpperCase()+'</small>'+(s.is_reference?'<span class="reference-tag">Referência · completar coleta</span>':'')+'</td><td>'+dateLabel(s.payload.date)+'<small>'+esc(s.payload.analyst||'Responsável a informar')+'</small></td><td>'+esc(s.payload.type)+'<small>'+esc(units.find(u=>u.id===s.unit_id)?.name)+'</small></td><td>'+status(s)+'</td><td>'+esc(s.review?.conclusion||'Aguardando revisão')+'</td><td><button class="small" data-detail="'+s.id+'">Visualizar</button></td></tr>').join('')+'</tbody></table>'+(rows.length?'':'<p class="empty">Nenhuma análise encontrada.</p>');}
 function showTab(name){
  page=name;
  root.querySelectorAll('.page').forEach(el=>el.hidden=el.id!==name);
  root.querySelectorAll('[data-tab]').forEach(el=>el.setAttribute('aria-selected',String(el.dataset.tab===name)));
  if(name==='painel')drawChart();
  if(name==='receitasR2'&&org&&!$('receitasR2').dataset.initialized){
   $('receitasR2').dataset.initialized='true';
   const component=recipeMount?Promise.resolve({mountRecipeR2:recipeMount}):import('./chemical-recipe-r2.mjs?v=3');
   component.then(({mountRecipeR2})=>mountRecipeR2($('receitasR2'),{
    units:units.filter(unit=>unit.name==='GAO LAVANDERIA'),actor:uid,responsible:profile?.full_name||profile?.username,canExecute:actor=>allowed('manage')||allowed('execute')&&actor===uid,canReview:allowed('manage')||allowed('review'),
    backend:recipeBackend
   })).then(cleanup=>{recipeCleanup=cleanup;if(!host.isConnected)recipeCleanup?.();}).catch(error=>{
    delete $('receitasR2').dataset.initialized;$('receitasR2').textContent=error.message;
   });
  }
 }
 function photoEndpoint(path){return '/storage/v1/object/authenticated/chemical-recipe-r2-evidence/'+path;}
 async function readRecipePhoto(path){
  const fetchPrivate=()=>fetch(BASE+photoEndpoint(path),{cache:'no-store',signal:AbortSignal.timeout(25000),
    headers:{apikey:KEY,Authorization:'Bearer '+token()}});
  let response=await fetchPrivate();
  if(response.status===401&&window.GAO_REFRESH_SESSION){await window.GAO_REFRESH_SESSION();response=await fetchPrivate();}
  if(!response.ok)throw Error('Foto privada indisponível para este perfil.');
  return response.blob();
 }
 const recipeRow=async(name,body)=>{const result=await rpc(name,body);return Array.isArray(result)?result[0]:result;};
 const recipeBackend={
  checklist:{
   list:(unit,machine)=>rpc('chemical_bath_checklist_list',{p_org:org,p_unit:unit,p_machine:machine}),
   save:(unit,machine,date,results)=>rpc('chemical_bath_checklist_register',{p_org:org,p_unit:unit,p_machine:machine,p_date:date,p_results:results})
  },
  reference:(unit,key,week)=>rpc('chemical_recipe_r2_reference',{p_org:org,p_unit:unit,p_key:key,p_week:week}),
  async find(unit,source,id){
   const rows=await api('/rest/v1/chemical_recipe_r2_sessions?'+new URLSearchParams({
    select:'*',organization_id:'eq.'+org,unit_id:'eq.'+unit,source:'eq.'+source,load_id:'eq.'+id,limit:1
   }));
   return rows[0];
  },
  open:(unit,recipe,load)=>recipeRow('chemical_recipe_r2_open',{p_org:org,p_unit:unit,p_recipe:recipe,p_load:load}),
  save:(s,status,capture,path,request)=>recipeRow('chemical_recipe_r2_save',{
   p_id:s.id,p_revision:s.revision,p_status:status,p_capture:capture,p_photo:path??null,p_request:request
  }),
  review:(s,opinion)=>recipeRow('chemical_recipe_r2_review',{p_id:s.id,p_revision:s.revision,p_opinion:opinion}),
  photo:readRecipePhoto,
  upload:(path,file)=>uploadRecipePhoto(path,file,{
   upload:(object,bytes)=>api('/storage/v1/object/chemical-recipe-r2-evidence/'+object,{
    method:'POST',blob:true,body:bytes,headers:{'Content-Type':bytes.type}
   }),
   download:readRecipePhoto
  })
 };
 function render(){
  $('recentTable').innerHTML=table(samples.filter(s=>!s.archived_at).slice(0,4));$('historyTable').innerHTML=table(filterSamples(samples,filters()));
  $('newButton').hidden=!(allowed('execute')||allowed('manage'));root.querySelectorAll('[data-new]').forEach(b=>b.hidden=!(allowed('execute')||allowed('manage')));
  $('criteriaForm').hidden=!allowed('parameters');
  const s=samples.find(s=>!s.archived_at&&s.is_reference)||samples.find(s=>!s.archived_at);
  $('samplePanel').innerHTML=s?'<div class="panelhead"><div><span class="eyebrow muted">'+(s.is_reference?'AMOSTRA DE REFERÊNCIA':'ÚLTIMA AMOSTRA')+'</span><h2 class="sample-title">'+esc(s.payload.source||s.payload.type)+'</h2><p>AQ-'+s.id.slice(0,8).toUpperCase()+' · '+dateLabel(s.payload.date)+'</p></div>'+status(s)+'</div><div class="metrics">'+PARAMS.filter(([k])=>s.payload.values?.[k]!=null).map(([k,label,unit])=>'<div class="metric"><span>'+label+'</span><b>'+fmt(s.payload.values[k])+'</b><em>'+esc(s.payload.units?.[k]??unit)+'</em><small>'+(s.payload.temperatures?.[k]!=null?'Leitura a '+fmt(s.payload.temperatures[k])+' °C':k==='temp'?'Temperatura informada':'')+'</small></div>').join('')+'<div class="sample-footer"><span>'+esc(s.payload.aspect||'Aspecto a informar')+' · '+esc(s.payload.odor||'Odor a informar')+'</span><button class="small" data-detail="'+s.id+'">Ver amostra ↗</button></div>':'<h2>Amostras e resultados</h2><p class="muted">Registre a primeira análise para acompanhar as medições.</p>';
  $('criteriaHistory').innerHTML='<h2>Versões publicadas</h2><div class="tablewrap" style="margin:16px 0"><table><thead><tr><th>Aplicação / ponto</th><th>Referência / método</th><th>Vigência</th><th>Revisão</th></tr></thead><tbody>'+criteria.map(c=>'<tr><td>'+esc(c.analysis_type)+'<small>'+esc([c.source,c.point,c.stage].filter(Boolean).join(' · ')||'Todos os pontos da unidade')+'</small></td><td>'+esc(c.reference)+'<small>'+esc(c.method)+' · '+esc(c.approver)+'</small></td><td>'+dateLabel(c.valid_from)+'</td><td>'+c.id.slice(0,8)+'</td></tr>').join('')+'</tbody></table></div>'+(criteria.length?'':'<p class="fieldnote">Nenhuma faixa cadastrada. As medições aguardam parâmetros.</p>');
  refreshChartChoices();drawChart();
 }
 async function reload(){const [rows,refs]=await Promise.all([all('chemical_analysis_samples',{select:'*',organization_id:'eq.'+org,order:'created_at.desc,id'}),all('chemical_analysis_criteria',{select:'*',organization_id:'eq.'+org,order:'created_at.desc,id'})]);if(!host.isConnected)return;samples=rows;criteria=refs;render();}
 async function load(){
  notify('Carregando análises químicas…');
  try{
   session=await window.GAO_AUTH_READY;session=window.GAO_AUTH_SESSION||session;if(!session?.user?.id)throw Error('Entre no Portal para acessar as análises.');uid=session.user.id;
   const memberships=await api('/rest/v1/memberships?select=*,organizations!inner(kind,active)&profile_id=eq.'+uid+'&active=eq.true');
   const member=memberships.find(m=>m.organizations?.kind==='gao'&&m.organizations.active);if(!member)throw Error('Seu usuário não possui vínculo ativo com a GAO.');org=member.organization_id;
   const perms=await api('/rest/v1/member_permissions?select=permission_code&allowed=eq.true&membership_id=eq.'+member.id);can={admin:member.role_name==='Administrador Geral'};for(const p of perms)if(p.permission_code.startsWith('production.analyses.'))can[p.permission_code.split('.').at(-1)]=true;
   if(!Object.values(can).some(Boolean))throw Error('Seu perfil não tem acesso às análises químicas. Solicite a liberação em Produção > Análises químicas.');
   units=await api('/rest/v1/units?select=id,name&active=eq.true&organization_id=eq.'+org+'&order=name');
   if(!member.all_units&&!can.admin){const scoped=await api('/rest/v1/membership_units?select=unit_id&membership_id=eq.'+member.id);const ids=new Set([member.unit_id,...scoped.map(u=>u.unit_id)]);units=units.filter(u=>ids.has(u.id));}
   profile=(await api('/rest/v1/profiles?select=full_name,username&id=eq.'+uid))[0];
   $('sampleUnit').innerHTML=$('criteriaUnit').innerHTML=unitOptions();$('filterUnit').innerHTML='<option value="">Todas</option>'+unitOptions();
   const gao=units.find(u=>u.name==='GAO LAVANDERIA');if(gao){$('sampleUnit').value=gao.id;$('criteriaUnit').value=gao.id;}
   fillCriteria();await reload();notify('');
   // Evidence data are requested separately, not in every history row.
   void loadEvidence(false);
   if(launch||location.pathname.replace(/\/+$/,'')===ROUTE+'/lancar')showTab('receitasR2');
   else if(page==='receitasR2')showTab(page);
   try{products=await api('/rest/v1/chemical_products?select=id,name&active=eq.true&order=name');}catch{products=[];}
   const list=document.createElement('datalist');list.id='chemicalProductOptions';list.innerHTML=products.map(p=>'<option value="'+esc(p.name)+'"></option>').join('');root.appendChild(list);$('analysisForm').elements.products.setAttribute('list',list.id);
  }catch(error){notify(error.message,true);$('samplePanel').innerHTML='<h2>Não foi possível carregar</h2><p class="fieldnote">'+esc(error.message)+'</p><button id="retryLoad">Tentar novamente</button>';$('retryLoad').onclick=load;}
 }
 async function evidenceRows(sample){return api('/rest/v1/chemical_analysis_evidence?select=*&organization_id=eq.'+org+'&sample_id=eq.'+sample+'&order=created_at,id');}
 async function photoSource(photo){if(photo.inline_data)return photo.inline_data;if(photoCache.get(photo.id)?.expires>Date.now())return photoCache.get(photo.id).url;const signed=await api('/storage/v1/object/sign/chemical-analysis-evidence/'+photo.storage_path,{method:'POST',body:{expiresIn:1800}});const url=BASE+'/storage/v1'+signed.signedURL;photoCache.set(photo.id,{url,expires:Date.now()+25*60000});return url;}
 async function loadEvidence(gallery=true){try{photos=await api('/rest/v1/chemical_analysis_evidence?select=*&organization_id=eq.'+org+
 (gallery?'&or=(sample_id.eq.'+referenceId+',sample_id.is.null)':'&sample_id=eq.'+referenceId+'&limit=4')+'&order=created_at,id');for(const p of photos.slice(0,4))p.src=await photoSource(p);$('evidenceStrip').innerHTML=photos.filter(p=>p.sample_id===referenceId).slice(0,4).map(p=>photoButton(p)).join('');$('gallery').innerHTML=photos.map(p=>photoButton(p)).join('');}catch(error){$('evidenceStrip').textContent='As fotos não carregaram. Abra novamente a análise para tentar.';}}
 function photoButton(p){return '<button class="photo-button" data-photo="'+p.id+'">'+(p.name.toLowerCase().endsWith('.pdf')?'<span>Documento PDF</span>':(p.src?'<img loading="lazy" src="'+esc(p.src)+'" alt="'+esc(p.name)+'">':'<span>Abrir foto</span>'))+'<span>'+esc(p.name)+(p.sample_id?'':' · Amostra a identificar')+'</span></button>';}
 async function showPhoto(id){try{const p=photos.find(p=>p.id===id)||draftImages.find(p=>p.id===id)||files.find(p=>p.id===id);if(!p)return;const url=p.src||await photoSource(p);if((p.name||p.file?.name||'').toLowerCase().endsWith('.pdf')){const link=document.createElement('a');link.href=url;link.target='_blank';link.rel='noopener';link.click();return;}$('photoTitle').textContent=p.name;$('fullPhoto').src=url;$('photoModal').showModal();}catch(error){toast(error.message);}}
 function fillReadings(s){const p=s?.payload||{};const row=([key,label,unit])=>'<div class="paramgrid"><span>'+label+' '+(key==='salt'?'<select name="u_salt" aria-label="Unidade de salinidade"><option '+(p.units?.salt==='ppm'?'selected':'')+'>ppm</option><option '+(p.units?.salt==='%'?'selected':'')+'>%</option></select>':'<small>'+unit+'</small>')+'</span><label class="field"><span class="sr">Resultado de '+label+'</span><input name="v_'+key+'" inputmode="decimal" placeholder="Não medido" value="'+esc(p.values?.[key]??'')+'"></label><label class="field"><span class="sr">Temperatura da leitura de '+label+'</span>'+(key==='temp'?'<small>Resultado em °C</small>':'<input name="t_'+key+'" inputmode="decimal" placeholder="Opcional" value="'+esc(p.temperatures?.[key]??'')+'">')+'</label></div>';
 const primary=new Set(['ph','temp','tds','ec','alk']);
 $('readingFields').innerHTML=PARAMS.filter(([key])=>primary.has(key)).map(row).join('')+
  '<details '+(PARAMS.some(([key])=>!primary.has(key)&&p.values?.[key]!=null)?'open':'')+
  '><summary>Outras medições</summary>'+PARAMS.filter(([key])=>!primary.has(key)).map(row).join('')+'</details>';
 }

 function formType(){const bath=$('analysisType').value!=='Água';$('bathFields').hidden=!bath;$('analysisForm').elements.machine.required=bath;$('analysisForm').elements.stage.required=bath;$('analysisTitle').textContent='Análise · '+$('analysisType').value;}
 async function openForm(type='Água',s=null){
  if(s&&!editable(s)||!s&&!allowed('execute')&&!allowed('manage'))return;
  const legacyType=$('analysisType');
  for(const option of legacyType.options)option.disabled=!s&&option.value!=='Água';
  if(!s&&type!=='Água'){showTab('receitasR2');return;}
  const form=$('analysisForm');for(const p of files)URL.revokeObjectURL(p.src);form.reset();payloadFingerprint=null;formId=s?.id||crypto.randomUUID();expected=s?.revision||0;requestId=crypto.randomUUID();files=[];draftImages=[];form.elements.recordId.value=formId;
  form.elements.type.value=s?.payload.type||type;
  if(!s){
   const civil=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}).format(new Date());
   form.elements.date.value=day();form.elements.time.value=civil.slice(-5);
  }
  for(const key of metadata)if(s?.payload[key]!=null)form.elements[key].value=s.payload[key];
  form.elements.unit.value=s?.unit_id||units.find(u=>u.name==='GAO LAVANDERIA')?.id||units[0]?.id||'';form.elements.unit.disabled=!!s;
  form.elements.analyst.value=s?.payload.analyst||profile?.full_name||profile?.username||'';
  form.elements.analyst.placeholder='Nome do responsável pela coleta';form.elements.products.placeholder='Produto cadastrado e dosagem aplicada';
  $('formError').textContent='';fillReadings(s);formType();$('filePreview').innerHTML='';$('analysisModal').showModal();
  if(s)try{draftImages=await evidenceRows(s.id);previewFiles();}catch(error){$('formError').textContent='As evidências existentes não carregaram: '+error.message;}
 }
 function previewFiles(){
  $('filePreview').innerHTML=draftImages.map(photoButton).join('')+files.map((p,i)=>
   '<article class="analysis-preview-item"><button class="photo-button" type="button" data-photo="'+esc(p.id)+'">'+
   '<img src="'+esc(p.src)+'" alt="'+esc(p.file.name)+'"><span>'+esc(p.file.name)+'</span></button>'+
   '<small>'+(p.attached?'Enviada':p.uploaded?'Vínculo pendente':'Pronta para enviar')+'</small>'+
   '<button type="button" class="small" data-remove-file="'+i+'" '+(p.uploaded?'disabled':'')+'>Remover</button></article>').join('');
 }
 function setBusy(on){saving=on;$('analysisForm').querySelector('.modalbody').inert=on;$('analysisForm').setAttribute('aria-busy',String(on));$('analysisForm').querySelector('[type=submit]').disabled=on;$('analysisForm').querySelector('[type=submit]').textContent=on?'Salvando…':'Registrar coleta';}
 async function save(event){event.preventDefault();if(saving)return;setBusy(true);$('formError').textContent='';
  try{
   const form=$('analysisForm'), data=new FormData(form),payload=Object.fromEntries(metadata.map(k=>[k,String(data.get(k)||'').trim()]));payload.unit=form.elements.unit.value;
   payload.values={};payload.temperatures={};payload.units={};for(const [key,,unit] of PARAMS){const n=numeric(data.get('v_'+key));if(n!=null){payload.values[key]=n;payload.units[key]=key==='salt'?data.get('u_salt'):unit;}const t=numeric(data.get('t_'+key));if(t!=null)payload.temperatures[key]=t;}
   for(const k of ['load','duration'])if(payload[k])payload[k]=String(numeric(payload[k]));validateSample(payload);
   const fingerprint=JSON.stringify(payload);if(payloadFingerprint!==fingerprint){payloadFingerprint=fingerprint;requestId=crypto.randomUUID();}
   const saved=await rpc('chemical_analysis_save',{p_id:formId,p_org:org,p_unit:form.elements.unit.value,p_payload:payload,p_expected_revision:expected,p_request:requestId});expected=saved.revision;
   await persistAnalysisPhotos({files,org,sample:formId,
    upload:(path,file)=>api('/storage/v1/object/chemical-analysis-evidence/'+path,
     {method:'POST',body:file,blob:true,headers:{'Content-Type':file.type,'x-upsert':'false'}}),
    attach:args=>rpc('chemical_analysis_attach_photo',args)
   });
   $('analysisModal').close();notify('Coleta e evidências registradas.');toast('Coleta registrada · AQ-'+formId.slice(0,8).toUpperCase());
   try{await reload();}catch{notify('Coleta registrada. Atualize a página para conferir o histórico.',true);}

  }catch(error){$('formError').textContent=error.message+(expected>0?' A coleta está registrada. Reenvie para concluir as evidências pendentes.':' O preenchimento foi mantido.');previewFiles();}finally{setBusy(false);}
 }
 function readingTable(s){const p=s.payload;return '<table><thead><tr><th>Parâmetro</th><th>Resultado</th><th>Unidade</th><th>Temperatura da leitura</th></tr></thead><tbody>'+PARAMS.filter(([k])=>p.values?.[k]!=null).map(([k,label,unit])=>'<tr><td>'+label+'</td><td>'+fmt(p.values[k])+'</td><td>'+esc(p.units?.[k]??unit)+'</td><td>'+fmt(p.temperatures?.[k])+(p.temperatures?.[k]!=null?' °C':'')+'</td></tr>').join('')+'</tbody></table>';}
 function details(s){const p=s.payload;return '<h2>AQ-'+s.id.slice(0,8).toUpperCase()+' · '+esc(p.type)+'</h2>'+status(s)+'<p class="detail-meta">Coleta '+dateLabel(p.date)+' '+esc(p.time)+' · '+esc(p.analyst||'Responsável a informar')+'<br>Registro '+esc(new Date(s.created_at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}))+'<br>Unidade '+esc(units.find(u=>u.id===s.unit_id)?.name)+' · Ponto '+esc(p.point||'a informar')+'<br>Origem '+esc(p.source)+' · Finalidade '+esc(p.purpose)+'<br>Instrumento '+esc(p.instrument)+' · Método '+esc(p.method)+'<br>Verificação / calibração '+esc(p.calibration||'A informar')+'</p>'+(p.type!=='Água'?'<p class="detail-meta">Máquina '+esc(p.machine)+' · Receita '+esc(p.recipe)+' · Etapa '+esc(p.stage)+'<br>Lote / comanda '+esc(p.batch)+' · Carga '+esc(p.load)+' kg · Tempo '+esc(p.duration)+' min<br>Produtos / dosagens '+esc(p.products)+'</p>':'')+readingTable(s)+'<p class="detail-meta">Aspecto: '+esc(p.aspect||'Não informado')+' · Odor: '+esc(p.odor||'Não informado')+'<br>Observações: '+esc(p.notes)+'</p><p class="fieldnote">Critério usado: '+esc(s.criteria_snapshot?.reference||'A cadastrar')+(s.criteria_id?' · Versão '+s.criteria_id.slice(0,8):'')+'<br>Resultado preservado na revisão '+s.revision+'. A publicação de novos critérios não altera análises anteriores.</p><p class="detail-meta"><b>Revisão técnica: '+esc(s.review?.conclusion||'Aguardando revisão')+'</b><br>'+esc(s.review?.notes||'')+'</p>';}
 async function openDetail(id){try{selected=samples.find(s=>s.id===id);if(!selected)return;$('detailTitle').textContent=selected.payload.type+' · '+esc(selected.payload.source||selected.payload.point);$('detailBody').innerHTML=details(selected)+'<h3>Evidências</h3><div id="detailPhotos" class="photo-strip"></div><div id="auditHistory"></div>';$('editRecord').hidden=!editable(selected);$('archiveRecord').hidden=!allowed('manage');$('archiveRecord').textContent=selected.archived_at?'Restaurar análise':'Arquivar análise';$('reviewButton').hidden=!allowed('review');$('reviewArea').hidden=true;$('detailModal').showModal();draftImages=await evidenceRows(id);for(const p of draftImages)p.src=await photoSource(p);$('detailPhotos').innerHTML=draftImages.map(photoButton).join('');const history=await api('/rest/v1/chemical_analysis_audit?select=changed_at,actor_id,after_data&sample_id=eq.'+id+'&order=changed_at.desc&limit=15');$('auditHistory').innerHTML='<h3 class="subhead">Histórico de alterações</h3>'+history.map(h=>'<p class="fieldnote">Revisão '+h.after_data.revision+' · '+new Date(h.changed_at).toLocaleString('pt-BR')+' · Usuário '+esc(h.actor_id?.slice(0,8)||'Importação da referência')+'</p>').join('');}catch(error){toast(error.message);}}
 async function action(kind,data={}){try{const saved=await rpc('chemical_analysis_action',{p_id:selected.id,p_expected_revision:selected.revision,p_action:kind,p_data:data});selected=saved;$('detailModal').close();await reload();toast('Alteração registrada.');}catch(error){toast(error.message);}}
 function fillCriteria(){$('criteriaRows').innerHTML=PARAMS.map(([k,label,unit])=>'<div class="paramgrid"><span>'+label+(k==='salt'?'<select name="u_salt" aria-label="Unidade de salinidade do critério"><option>ppm</option><option>%</option></select>':' <small>'+unit+'</small>')+'</span><label class="field"><span class="sr">Mínimo de '+label+'</span><input name="min_'+k+'" inputmode="decimal" placeholder="Sem limite"></label><label class="field"><span class="sr">Máximo de '+label+'</span><input name="max_'+k+'" inputmode="decimal" placeholder="Sem limite"></label></div>').join('');$('criteriaForm').elements.valid_from.value=day();}
 async function publishCriteria(event){event.preventDefault();if(!allowed('parameters'))return;const form=event.currentTarget,button=form.querySelector('[type=submit]');button.disabled=true;$('criteriaError').textContent='';try{const d=Object.fromEntries(new FormData(form)),limits={};for(const [k,label,unit] of PARAMS){const min=numeric(d['min_'+k]),max=numeric(d['max_'+k]);if(min!=null&&max!=null&&min>max)throw Error('Mínimo maior que máximo para '+label);if(min!=null||max!=null)limits[k]={min,max,unit:k==='salt'?d.u_salt:unit};}if(!Object.keys(limits).length)throw Error('Informe pelo menos uma faixa.');await api('/rest/v1/chemical_analysis_criteria',{method:'POST',body:{organization_id:org,unit_id:d.unit_id,analysis_type:d.type,source:d.source.trim(),point:d.point.trim(),stage:d.stage.trim(),valid_from:d.valid_from,reference:d.reference.trim(),method:d.method.trim(),approver:d.approver.trim(),limits}});await reload();toast('Nova versão publicada. O histórico anterior foi preservado.');}catch(error){$('criteriaError').textContent=error.message;}finally{button.disabled=false;}}
 function seriesKey(s){const p=s.payload;return JSON.stringify([s.unit_id,p.type,p.source,p.point,p.method||'',p.stage||'']);}
 function refreshChartChoices(){const select=$('chartSeries'),current=select.value,choices=new Map();for(const s of samples.filter(s=>!s.archived_at&&!s.is_reference&&validSampleDate(s.payload.date)))choices.set(seriesKey(s),s);select.innerHTML=[...choices].map(([k,s])=>'<option value="'+esc(k)+'">'+esc([s.payload.type,s.payload.source,s.payload.point,s.payload.method,s.payload.stage].filter(Boolean).join(' · '))+'</option>').join('');if(choices.has(current))select.value=current;}
 function drawChart(){if(page!=='painel'||!host.isConnected)return;const canvas=$('chart'),w=Math.max(220,canvas.getBoundingClientRect().width),h=210,dpr=devicePixelRatio||1;canvas.width=w*dpr;canvas.height=h*dpr;const c=canvas.getContext('2d');if(!c)return;c.scale(dpr,dpr);const key=$('chartMetric').value,scope=$('chartSeries').value;let rows=[];if(scope){const [unit,type,source,point,method,stage]=JSON.parse(scope);rows=comparableSeries(samples,key,{unit,type,source,point,method,stage});}rows=rows.slice(-20);const unit=rows[0]?.payload.units?.[key];rows=rows.filter(r=>r.payload.units?.[key]===unit);if(!rows.length){c.fillStyle='#718996';c.font='13px Segoe UI';c.fillText('Aguardando histórico de coletas.',15,95);$('chartCaption').textContent='A referência sem data não entra na evolução. Selecione medições do mesmo ponto, método e unidade.';return;}
 const values=rows.map(s=>s.payload.values[key]),trend=linearTrend(rows.map(r=>({date:r.payload.date,time:r.payload.time,value:r.payload.values[key]})));const min=Math.min(...values,...trend||[]),max=Math.max(...values,...trend||[]),pad=(max-min||Math.max(1,max*.1))*.3;const low=min-pad,high=max+pad,left=43,right=w-18,top=28,bottom=158;const y=v=>bottom-(v-low)/(high-low)*(bottom-top);const times=rows.map(r=>Date.parse(r.payload.date+'T'+(r.payload.time||'00:00')+'Z')),span=times.at(-1)-times[0],x=i=>span?left+(right-left)*(times[i]-times[0])/span:(left+right)/2;
 c.font='10px Segoe UI';for(let i=0;i<4;i++){const v=low+(high-low)*i/3;c.strokeStyle='#e5edef';c.beginPath();c.moveTo(left,y(v));c.lineTo(right,y(v));c.stroke();c.fillStyle='#718996';c.fillText(fmt(v),0,y(v)+3);}c.strokeStyle='#087d79';c.lineWidth=2;c.beginPath();rows.forEach((s,i)=>i?c.lineTo(x(i),y(values[i])):c.moveTo(x(i),y(values[i])));c.stroke();rows.forEach((s,i)=>{c.fillStyle='#087d79';c.beginPath();c.arc(x(i),y(values[i]),4,0,Math.PI*2);c.fill();if(rows.length<=7){c.font='bold 10px Segoe UI';c.textAlign='center';c.fillText(fmt(values[i]),x(i),y(values[i])-12);c.font='10px Segoe UI';c.fillStyle='#718996';c.fillText(dateLabel(s.payload.date).slice(0,5),x(i),185);}});if(trend){c.strokeStyle='#c78b35';c.setLineDash([5,4]);c.beginPath();trend.forEach((v,i)=>i?c.lineTo(x(i),y(v)):c.moveTo(x(i),y(v)));c.stroke();c.setLineDash([]);}c.textAlign='left';$('chartCaption').textContent=rows.length+' medições · '+(unit||'pH')+' · Verde: medido.'+(trend?' Dourado: tendência linear sobre datas reais.':' Tendência disponível a partir de 3 medições em datas distintas.');}
 async function report(rows){const logo=getComputedStyle(document.documentElement).getPropertyValue('--liquid-logo').trim().replace(/^url\(["']?|["']?\)$/g,'');if(!rows.length){toast('Selecione ao menos uma análise.');return;}const win=window.open('','_blank');if(!win){toast('Permita a abertura da prévia de relatório no navegador.');return;}win.document.write('<p>Preparando relatório…</p>');try{const blocks=[];for(const s of rows){const evidence=await evidenceRows(s.id),images=[];for(const p of evidence){const src=await photoSource(p);if(!p.name.toLowerCase().endsWith('.pdf'))images.push('<figure><img src="'+esc(src)+'"><figcaption>'+esc(p.name)+'</figcaption></figure>');else images.push('<p><a href="'+esc(src)+'">'+esc(p.name)+'</a></p>');}blocks.push('<section>'+details(s)+'<div class="photos">'+images.join('')+'</div></section>');}openReport('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Relatório de análises químicas GAO</title><style>body{font:14px Segoe UI,Arial;color:#173c4d;background:#edf4f7;margin:0}main{max-width:1000px;background:white;margin:25px auto;padding:35px}.head{padding:24px;background:#102f42;color:white;border-radius:13px}.head img{max-width:150px;background:white;border-radius:8px}h1{font-size:27px}h2{margin-top:25px}p{line-height:1.7}table{width:100%;border-collapse:collapse;font-size:12px}th,td{text-align:left;padding:10px;border-bottom:1px solid #dce6e9}th{background:#e5f0f4}.detail-meta,.fieldnote{font-size:12px;color:#527080}.status{padding:7px;background:#fff3df;display:inline-block;border-radius:5px}.photos{display:flex;flex-wrap:wrap;gap:10px}figure{margin:10px 0;font-size:11px}figure img{width:150px;height:180px;object-fit:contain}section{padding-bottom:20px;border-bottom:1px solid #dce6e9}nav{padding:15px;text-align:center}button{padding:12px 20px;background:#087d79;color:white;border:0;border-radius:8px;font:inherit}@media print{nav{display:none}body{background:white}main{margin:0;padding:0;max-width:none}.head{print-color-adjust:exact}tr,figure{break-inside:avoid}@page{size:A4;margin:14mm}}</style><nav class="print"></nav><main><header class="head"><img src="'+esc(logo||location.origin+'/assets/logo-gao.png')+'" onerror="this.hidden=true" alt="GAO Lavanderia"><p>GAO LAVANDERIA · PRODUÇÃO</p><h1>Relatório de análises químicas</h1><p>Emissão '+new Date().toLocaleString('pt-BR')+' · '+rows.length+' amostra(s)</p></header>'+blocks.join('')+'</main></html>','Analises_Quimicas_GAO_'+day(),{page:win});}catch(error){win.close();toast(error.message);}}
 function exportCsv(){const rows=filterSamples(samples,filters()),head=['Amostra','Unidade','Tipo','Origem','Ponto','Data','Hora','Responsável','Máquina','Etapa','Método','Avaliação','Revisão técnica',...PARAMS.flatMap(([,label])=>[label,'Unidade de '+label,'Temperatura de '+label])];const content=[head,...rows.map(s=>{const p=s.payload;return [s.id,units.find(u=>u.id===s.unit_id)?.name,p.type,p.source,p.point,p.date,p.time,p.analyst,p.machine,p.stage,p.method,s.assessment,s.review?.conclusion,...PARAMS.flatMap(([k,,u])=>[p.values?.[k],p.units?.[k]??u,p.temperatures?.[k]])];})].map(r=>r.map(csvCell).join(';')).join('\r\n');const url=URL.createObjectURL(new Blob(['\ufeff'+content],{type:'text/csv;charset=utf-8'}));temporaryUrls.push(url);const a=document.createElement('a');a.href=url;a.download='Analises_Quimicas_GAO.csv';a.click();}
 root.addEventListener('click',event=>{const b=event.target.closest('button');if(!b)return;if(b.dataset.close){if(saving&&b.dataset.close==='analysisModal')return;$(b.dataset.close).close();}if(b.dataset.tab)showTab(b.dataset.tab);if(b.dataset.jump)showTab(b.dataset.jump);if(b.dataset.new)openForm(b.dataset.new);if(b.dataset.detail)openDetail(b.dataset.detail);if(b.dataset.photo)showPhoto(b.dataset.photo);if(b.dataset.removeFile!==undefined){const index=Number(b.dataset.removeFile);if(files[index]&&!files[index].uploaded){URL.revokeObjectURL(files[index].src);files.splice(index,1);previewFiles();}}});
 $('newButton').onclick=()=>openForm();$('analysisForm').onsubmit=save;$('analysisType').onchange=formType;$('analysisModal').addEventListener('cancel',e=>{if(saving)e.preventDefault();});
 $('editRecord').onclick=()=>{$('detailModal').close();openForm(selected.payload.type,selected);};$('archiveRecord').onclick=()=>action(selected.archived_at?'restore':'archive');
 $('reviewButton').onclick=()=>{$('reviewArea').hidden=false;$('reviewArea').innerHTML='<form id="reviewForm"><label class="field">Conclusão técnica<select name="conclusion"><option>Em avaliação</option><option>Liberado</option><option>Reprovado</option></select></label><label class="field">Parecer / ação, responsável e prazo<textarea name="notes" required></textarea></label><button class="primary" type="submit">Salvar revisão técnica</button></form>';$('reviewForm').onsubmit=e=>{e.preventDefault();action('review',Object.fromEntries(new FormData(e.currentTarget)));};};
 $('detailReport').onclick=()=>report([selected]);$('reportButton').onclick=()=>report(page==='registros'?filterSamples(samples,filters()).filter(s=>!s.archived_at):samples.filter(s=>!s.archived_at));$('galleryButton').onclick=async()=>{evidenceReady??=loadEvidence();await evidenceReady;$('galleryModal').showModal();};
 $('takePhoto').onclick=()=>$('cameraInput').click();
 $('attachPhotos').onclick=()=>$('fileInput').click();
 for(const field of [$('cameraInput'),$('fileInput')])field.onchange=event=>{
  try{
   const selection=[...event.target.files];
   validateAnalysisPhotos(selection,files.length+draftImages.filter(image=>!image.name?.toLowerCase().endsWith('.pdf')).length);
   files.push(...selection.map(file=>({id:crypto.randomUUID(),name:file.name,file,src:URL.createObjectURL(file)})));
   $('formError').textContent='';previewFiles();
  }catch(error){$('formError').textContent=error.message;}
  finally{event.target.value='';}
 };

 $('criteriaForm').onsubmit=publishCriteria;for(const id of ['search','filterType','filterDate','filterUntil','filterUnit','filterStatus'])$(id).oninput=render;$('clearFilters').onclick=()=>{for(const id of ['search','filterType','filterDate','filterUntil','filterUnit','filterStatus'])$(id).value='';render();};$('exportCsv').onclick=exportCsv;$('chartMetric').onchange=drawChart;$('chartSeries').onchange=drawChart;
 const observer=new ResizeObserver(drawChart);observer.observe(host);host.cleanup=()=>{observer.disconnect();recipeCleanup?.();for(const url of temporaryUrls)URL.revokeObjectURL(url);for(const photo of files)URL.revokeObjectURL(photo.src);};
 await load();
}
function scan(){const host=document.getElementById('gao-chemical-analyses');if(host===activeHost)return;if(activeHost&&!activeHost.isConnected){activeHost.cleanup?.();activeHost=null;}if(host&&!host.shadowRoot){activeHost=host;mount(host).catch(error=>{host.textContent='Não foi possível carregar as análises: '+error.message;});}}
if(typeof document!=='undefined'){new MutationObserver(scan).observe(document.getElementById('root')||document.body,{childList:true,subtree:true});window.addEventListener('hashchange',scan);window.addEventListener('popstate',scan);scan();}
