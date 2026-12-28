/* Fase 2/A: revisão autorizada no servidor; carregado somente após autenticação. */
(()=>{
'use strict';
const SB='https://aotvwmuddqkqrvadngsn.supabase.co',KEY='sb_publishable_ItinV-uY40ibPEegIcfotw_laEMvH-F';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=d=>d?d.slice(0,10).split('-').reverse().join('/'):'—';
let access,rows=[],dialog,refreshing;
async function rpc(name,body={}){
 const session=window.GAO_AUTH_SESSION||await window.GAO_AUTH_READY;
 if(!session?.access_token)throw Error('Entre novamente para consultar a revisão.');
 const response=await fetch(SB+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
 const data=await response.json();if(!response.ok)throw Error(data.message||'Não foi possível concluir.');return data;
}
async function permitted(){if(access===undefined)access=await rpc('laundry_review_access');return !!access}
function rowHtml(r){return '<tr><td>'+fmt(r.service_date)+'</td><td>'+esc(r.client_name)+'</td><td><strong>'+esc(r.sector_name)+'</strong><small>'+esc(r.kind==='entrega'?'Entrega':'Coleta')+' · '+esc(({MANHA:'Manhã',TARDE:'Tarde',NOITE:'Noite'})[r.shift]||'Turno a conferir')+'</small></td><td>'+esc(r.reason)+'</td><td>'+Number(r.bag_count||0)+' saco(s)<small>'+Number(r.weight_kg||0).toLocaleString('pt-BR',{maximumFractionDigits:3})+' kg preservados</small></td><td><button type="button" data-resolve-review="'+esc(r.review_id)+'">Revisar</button></td></tr>'}
async function refresh(host){
 if(refreshing)return refreshing;
 refreshing=(async()=>{host.setAttribute('aria-busy','true');try{
  if(!await permitted()){host.remove();return}
  rows=await rpc('list_laundry_route_reviews');
  if(!host.isConnected)return;
  host.innerHTML='<header><div><h3>⚠ Pendências para revisão</h3><p>'+rows.length+' atendimento(s) aguardando supervisor · inclui dias anteriores</p></div><button type="button" data-refresh-review>Atualizar</button></header><p>Pesos e horários permanecem registrados. A decisão exige justificativa.</p><div class="gao-review-scroll"><table><thead><tr><th>Data</th><th>Cliente</th><th>Setor / turno</th><th>Motivo</th><th>Pesagens</th><th>Ação</th></tr></thead><tbody>'+(rows.map(rowHtml).join('')||'<tr><td colspan="6">Nenhuma pendência para revisão no seu acesso.</td></tr>')+'</tbody></table></div><p class="gao-review-message" role="status"></p>';
  host.querySelector('[data-refresh-review]').onclick=()=>refresh(host);
  host.querySelectorAll('[data-resolve-review]').forEach(b=>b.onclick=()=>openReview(b.dataset.resolveReview,host,b));
 }catch(e){host.innerHTML='<p role="alert">'+esc(e.message)+'</p><button type="button">Tentar novamente</button>';host.querySelector('button').onclick=()=>refresh(host)}finally{host.removeAttribute('aria-busy');refreshing=null}})();return refreshing;
}
async function mount(parent){if(!parent||parent.querySelector('#gao-route-reviews'))return;const section=document.createElement('section');section.id='gao-route-reviews';section.className='gao-route-reviews';section.innerHTML='<p role="status">Conferindo pendências para revisão…</p>';parent.appendChild(section);await refresh(section)}
function closeDialog(){if(!dialog)return;const previous=dialog._previous;dialog.remove();dialog=null;previous?.focus()}
function openReview(id,host,button){
 const r=rows.find(x=>x.review_id===id);if(!r||dialog)return;
 dialog=document.createElement('dialog');dialog.className='gao-review-dialog';dialog._previous=button;
 const bagged=r.kind==='coleta'&&Number(r.bag_count)>0;
 dialog.innerHTML='<form><header><div><p>REVISÃO DO SUPERVISOR</p><h2>'+esc(r.sector_name)+'</h2></div><button type="button" data-close aria-label="Fechar revisão">×</button></header><p>'+esc(r.client_name)+' · '+fmt(r.service_date)+' · '+esc(r.kind==='entrega'?'Entrega':'Coleta')+'</p><div class="gao-review-reason"><strong>'+esc(r.reason)+'</strong><p>'+Number(r.bag_count||0)+' saco(s) · '+Number(r.weight_kg||0).toLocaleString('pt-BR',{maximumFractionDigits:3})+' kg registrados</p></div><fieldset><legend>Como resolver?</legend><label><input type="radio" name="action" value="RETOMAR" required checked> Reabrir para o profissional conferir e finalizar</label><label><input type="radio" name="action" value="NAO_REALIZADA" '+(bagged?'disabled':'')+'> Confirmar que não foi realizada</label>'+(bagged?'<p>Há pesos registrados. Reabra para conferência; os pesos não serão apagados.</p>':'')+'</fieldset><label class="gao-review-note">Justificativa<textarea name="note" required rows="3" maxlength="2000" placeholder="Explique a decisão para ficar no histórico"></textarea></label><p role="alert" class="gao-review-error"></p><footer><button type="button" data-close>Cancelar</button><button type="submit">Confirmar decisão</button></footer></form>';
 document.body.appendChild(dialog);dialog.querySelectorAll('[data-close]').forEach(b=>b.onclick=closeDialog);dialog.addEventListener('cancel',e=>{e.preventDefault();closeDialog()});
 dialog.querySelector('form').onsubmit=async e=>{e.preventDefault();const form=e.currentTarget,note=form.elements.note.value.trim();if(!note){form.elements.note.focus();return}const submit=form.querySelector('[type=submit]');if(submit.disabled)return;const selected=form.elements.action.value;if(!selected)return;
  submit.disabled=true;submit.textContent='Registrando…';form.querySelector('.gao-review-error').textContent='';
  try{await rpc('resolve_laundry_route_review',{p_review_id:r.review_id,p_action:selected,p_note:note,p_expected_requested_at:r.requested_at});closeDialog();await refresh(host);const message=host.querySelector('.gao-review-message');if(message)message.textContent='Decisão registrada com usuário, data e justificativa. Atualize a fila operacional para continuar.';document.dispatchEvent(new Event('gao-laundry-review-resolved'));}
  catch(error){if(!dialog)return;form.querySelector('.gao-review-error').textContent=error.message;submit.disabled=false;submit.textContent='Confirmar decisão'}
 };
 dialog.showModal();dialog.querySelector('textarea').focus();
}
async function open(){try{if(!await permitted()){alert('Este atendimento aguarda revisão do supervisor. Pesos e horários foram preservados.');return}const parent=document.querySelector('#gao-dash-v68,#gao-collection-v61,#gao-v622-host');if(!parent)return;await mount(parent);const host=parent.querySelector('#gao-route-reviews');await refresh(host);host?.scrollIntoView({block:'start',behavior:'smooth'})}catch(e){alert(e.message)}}
window.GAOLaundryReviews=Object.freeze({mount,open});
})();
