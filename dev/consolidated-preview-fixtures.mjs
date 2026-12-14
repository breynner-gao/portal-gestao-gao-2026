// Offline adapters for the preview. No production endpoint is contacted.
import {mountSewing} from '../quality-sewing-v1.mjs';
import {mount as mountAnalysis} from '../chemical-analysis-ui-v1.mjs';

const user={id:'00000000-0000-0000-0000-000000000001'};
const org='00000000-0000-0000-0000-000000000002';
const unit='00000000-0000-0000-0000-000000000003';
window.GAO_AUTH_SESSION={user,access_token:'offline-preview'};
window.GAO_AUTH_READY=Promise.resolve(window.GAO_AUTH_SESSION);

if(document.body.dataset.module==='sewing'){
 const entries=[];
 const api=async (name,query='',options={})=>{
  if(name==='rpc/quality_sewing_access')return {write:true,manage:true};
  if(name==='rpc/quality_sewing_operators')return [{id:user.id,label:'Cleice · perfil de teste'}];
  if(name==='quality_sewing_entries'&&options.method==='POST'){
   if(!entries.some(row=>row.id===options.body.id))entries.push({...options.body,operator_id:user.id});
   return null;
  }
  if(name==='quality_sewing_entries')return entries;
  if(['quality_sewing_history','quality_sewing_history_operator_links'].includes(name))return [];
  throw Error('Operação fora da prévia.');
 };
 mountSewing(document.getElementById('q142'),api,{repairsOnly:true,launch:true});
}else{
 const samples=new Map(), blobs=new Map(), evidence=new Map();
 let failAttachment=false;
 document.querySelector('[data-simulate]').onclick=event=>{
  failAttachment=true;
  event.target.textContent='O próximo vínculo de foto vai falhar uma vez';
 };
 window.fetch=async (input, options={})=>{
  const url=new URL(input);
  const method=options.method||'GET';
  const json=()=>JSON.parse(options.body||'{}');
  const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
  const table=url.pathname.split('/').at(-1);
  if(table==='memberships')return reply([{id:'membership',organization_id:org,role_name:'Qualidade',all_units:true,organizations:{kind:'gao',active:true}}]);
  if(table==='member_permissions')return reply(['view','execute','manage','review','parameters'].map(permission=>({permission_code:'production.analyses.'+permission})));
  if(table==='units')return reply([{id:unit,name:'GAO LAVANDERIA'}]);
  if(table==='profiles')return reply([{full_name:'Qualidade · perfil de teste'}]);
  if(table==='chemical_analysis_samples')return reply([...samples.values()]);
  if(['chemical_analysis_criteria','chemical_analysis_audit','chemical_products'].includes(table))return reply([]);
  if(table==='chemical_analysis_evidence'){
   const sampleId=url.searchParams.get('sample_id')?.slice(3);
   return reply(sampleId?[...evidence.values()].filter(image=>image.sample_id===sampleId):[]);
  }
  if(table==='chemical_analysis_save'){
   const payload=json();
   const old=samples.get(payload.p_id);
   if(old?.last_request_id===payload.p_request)return reply(old);
   const row={id:payload.p_id,unit_id:payload.p_unit,organization_id:org,created_by:user.id,created_at:new Date().toISOString(),
    revision:(old?.revision||0)+1,payload:payload.p_payload,last_request_id:payload.p_request,assessment:'Aguardando parâmetros'};
   samples.set(row.id,row);
   return reply(row);
  }
  if(table==='chemical_analysis_attach_photo'){
   if(failAttachment){failAttachment=false;return reply({message:'Falha simulada no vínculo da foto.'},503);}
   const photo=json();
   if(!blobs.has(photo.p_path)||!samples.has(photo.p_sample))return reply({message:'Arquivo indisponível.'},422);
   if(!evidence.has(photo.p_id)) {
    const inline_data=await new Promise((resolve,reject)=>{
     const reader=new FileReader();
     reader.onload=()=>resolve(reader.result);
     reader.onerror=reject;
     reader.readAsDataURL(blobs.get(photo.p_path));
    });
    evidence.set(photo.p_id,{id:photo.p_id,sample_id:photo.p_sample,name:photo.p_name,inline_data});
   }
   return reply(photo.p_id);
  }
  if(method==='POST'&&url.pathname.startsWith('/storage/v1/object/chemical-analysis-evidence/')){
   const path=url.pathname.split('/chemical-analysis-evidence/')[1];
   if(blobs.has(path))return reply({message:'Already exists'},409);
   blobs.set(path,options.body);
   return reply({Key:path});
  }
  return reply({message:'Operação fora da prévia.'},403);
 };
 mountAnalysis(document.getElementById('preview-analyses'),{launch:false,previewStyles:document.getElementById('analysis-style').textContent});
}
