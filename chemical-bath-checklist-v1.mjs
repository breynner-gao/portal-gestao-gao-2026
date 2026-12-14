import {esc} from './chemical-analysis-rules-v1.mjs?v=3';
const checks={steam:'Entrada de vapor',water:'Entrada de água',sanitizer:'Entrada de saneante',drain:'Funcionamento do dreno'};
const currentDate=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',dateStyle:'short'}).format(new Date());
export function mountBathChecklist(panel,{context,backend,canWrite}){
 panel.innerHTML='<summary>Checklist semanal do banho de lavagem</summary><p>Controle operacional por máquina e semana ISO.</p><p data-bath-context></p>'+
  (canWrite?'<form class="r2-grid"><label>Data<input type="date" name="date" required></label>'+
  Object.entries(checks).map(([k,label])=>'<fieldset><legend>'+label+'</legend><label>Resultado<select name="'+k+'" required><option value="">Selecione</option><option>Conforme</option><option>Desvio</option></select></label><label>Observação<input name="'+k+'_note" maxlength="400"></label></fieldset>').join('')+
  '<div><button type="submit" class="primary">Registrar verificação</button></div></form>':'')+
  '<p role="status"></p><div data-bath-history></div>';
 const form=panel.querySelector('form'),history=panel.querySelector('[data-bath-history]'),feedback=panel.querySelector('[role=status]');
 let revision=0;
 async function refresh({preserveNotice=false}={}){
  if(!panel.open)return;
  const current=++revision,{unit,machine,responsible}=context();
  panel.querySelector('[data-bath-context]').textContent=[machine,responsible].filter(Boolean).join(' · ');
  if(!preserveNotice)feedback.textContent='';
  history.replaceChildren();
  if(!unit||!machine){feedback.textContent='Selecione a máquina para consultar o checklist.';return;}
  try{
   const rows=await backend.list(unit,machine);
   if(revision!==current)return;
   history.innerHTML=rows.length?rows.map(r=>'<details><summary>'+esc(r.iso_week)+' · '+esc(r.check_date)+' · '+esc(r.responsible)+'</summary><ul>'+
    Object.entries(checks).map(([k,label])=>'<li>'+label+' · '+esc(r.results[k]?.result)+(r.results[k]?.note?' · '+esc(r.results[k].note):'')+'</li>').join('')+'</ul></details>').join(''):'<p>Nenhum checklist para esta máquina.</p>';
  }catch(error){if(revision===current)feedback.textContent=error.message;}
 }
 panel.ontoggle=()=>refresh();
 if(!form)return refresh;
 const date=form.elements.date;date.value=date.max=currentDate();
 form.oninput=()=>Object.keys(checks).forEach(k=>{form.elements[k+'_note'].required=form.elements[k].value==='Desvio';});
 form.onsubmit=async event=>{
  event.preventDefault();
  const submit=form.querySelector('button'),{unit,machine}=context();
  if(submit.disabled||!unit||!machine)return;
  const results=Object.fromEntries(Object.keys(checks).map(k=>[k,{result:form.elements[k].value,note:form.elements[k+'_note'].value.trim()}]));
  if(Object.values(results).some(row=>row.result==='Desvio'&&!row.note)){feedback.textContent='Informe uma observação para cada desvio.';return;}
  submit.disabled=true;
  try{
   await backend.save(unit,machine,date.value,results);
   form.reset();date.value=currentDate();form.oninput();
   feedback.textContent='Checklist registrado.';await refresh({preserveNotice:true});
  }catch(error){feedback.textContent=error.message;}
  finally{submit.disabled=false;}
 };
 return refresh;
}
