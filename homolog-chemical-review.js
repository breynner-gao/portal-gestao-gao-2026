/* Avisos exclusivos da auditoria em homologação. */
(() => {
 'use strict';let attempted=false;
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const fmt=(v,n=2)=>Number(v).toLocaleString('pt-BR',{minimumFractionDigits:n,maximumFractionDigits:n});
 async function mount(){
  if(location.pathname!=='/quimicos'){attempted=false;return;}
  if(attempted||document.getElementById('homolog-chemical-review'))return;
  const parent=document.querySelector('.gao-main');if(!parent)return;attempted=true;
  try{
   const session=window.GAO_AUTH_SESSION||await window.GAO_AUTH_READY;if(!session?.access_token)return;
   const query=new URLSearchParams({select:'week_number,chemical_week_metrics(kg_crm,crm_centavos_per_kg),chemical_equipment_metrics(equipment,processed_kg,weight_input_unit,weight_input_value,calculated_cost),chemical_consumptions(equipment,consumption_liters,calculated_cost,chemical_products(name))',week_year:'eq.2026',week_number:'eq.49',calendar_basis:'eq.ISO',deleted_at:'is.null'});
   const response=await fetch('https://aotvwmuddqkqrvadngsn.supabase.co/rest/v1/chemical_weeks?'+query,{headers:{apikey:'sb_publishable_ItinV-uY40ibPEegIcfotw_laEMvH-F',Authorization:'Bearer '+session.access_token},signal:AbortSignal.timeout(15000)});if(!response.ok)return;
   const row=(await response.json())[0];if(!row)return;
   const eq=row.chemical_equipment_metrics.find(x=>x.equipment==='extratora');
   const avra=row.chemical_consumptions.find(x=>x.equipment==='extratora'&&/AVRA/i.test(x.chemical_products?.name||''));
   const host=document.createElement('section');host.id='homolog-chemical-review';host.style.cssText='padding:16px 20px;margin:16px 0;border:1px solid #b98c3d;border-radius:12px;background:#3a3020;color:#fff0cf';
   host.innerHTML='<strong>S49 · conferência pendente antes de corrigir</strong><p>Extratora: peso cadastrado <b>'+fmt(eq?.processed_kg,3)+' kg</b> · origem preservada: '+fmt(eq?.weight_input_value,3)+' '+esc(eq?.weight_input_unit)+'. Quantidade em conferência. Custo total: <b>R$ '+fmt(eq?.calculated_cost)+'</b>.</p><p>'+esc(avra?.chemical_products?.name||'AVRA')+': <b>'+fmt(avra?.consumption_liters,3)+' L</b> · <b>R$ '+fmt(avra?.calculated_cost)+'</b>. Conferir a quantidade de origem e o consumo anômalo de AVRA. Foi normalizada apenas a unidade do peso, sem corrigir a quantidade informada nem o consumo.</p><p>Histórico antigo: períodos S17–S43 preservados e identificados como <b>Calendário antigo</b>. O dia <b>25/10/2026 pertence à ISO 43 (19–25/10)</b>; a lacuna na transição permanece sinalizada, sem deslocamento de consumo.</p>';
   parent.prepend(host);
  }catch{attempted=false;}
 }
 let timer;new MutationObserver(()=>{clearTimeout(timer);timer=setTimeout(mount,500)}).observe(document.documentElement,{childList:true,subtree:true});window.addEventListener('popstate',mount);mount();
})();
