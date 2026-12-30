(()=>{'use strict';
const HASH='#relave', ROUTE='/quimicos/relave', STORE='gao.chemicals.relave.v122', WASTE_STORE='gao.chemicals.waste.v1', DATA='/assets/relave-gao-2026.json';
const n=v=>Number(String(v??'').replace(',','.'))||0, fmt=(v,d=2)=>Number(v||0).toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d}), pct=v=>fmt(v*100,2)+'%', esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const fields={
 surgical:[['surgicalOil','Óleo'],['surgicalBlood','Sangue'],['surgicalTorn','Rasgado'],['surgicalResidue','Resíduo'],['surgicalClean','Limpo'],['surgicalGlue','Cola / fita'],['surgicalPermanent','Permanente']],
 sheet:[['sheetYellow','Amarelo'],['sheetBlood','Sangue'],['sheetTorn','Rasgado'],['sheetResidue','Resíduo'],['sheetClean','Limpo'],['sheetGlue','Cola / fita'],['sheetPermanent','Permanente'],['sheetIroning','Passadoria'],['sheetInk','Tinta'],['sheetKnot','Nó']]
};
const chtKeys=['surgicalOil','surgicalBlood','surgicalResidue','sheetYellow','sheetBlood','sheetResidue'];
const gaoKeys=['surgicalTorn','surgicalClean','surgicalGlue','surgicalPermanent','sheetTorn','sheetClean','sheetGlue','sheetPermanent','sheetIroning','sheetInk','sheetKnot'];
let historical=[], mounted=false, dashboardWeek=null, comparisonWeek=null, dashboardMode="weekly", dashboardMonth=null;
const wasteDefaultCompanies=['INDCOM','BIOREVERSE'];
function stableId(x,i=0){return x.id||['relave',x.date||'sem-data',x.command||'sem-comanda',x.savedAt||i].join('-').replace(/[^\w.-]+/g,'_')}
function calc(x){const sum=ks=>ks.reduce((a,k)=>a+n(x[k]),0),cht=sum(chtKeys),gao=sum(gaoKeys),other=n(x.otherRelave),priv=n(x.privateRelave),computed=cht+gao+other,tri=n(x.totalSorted),isHist=x.__historical===true,total=Array.isArray(x.relaveItems)?x.relaveItems.reduce((a,i)=>a+n(i.weight),0):isHist&&n(x.relaveTotal)?n(x.relaveTotal):computed;return {...x,chtKg:isHist&&x.chtKg!=null?n(x.chtKg):cht,gaoKg:isHist&&x.gaoKg!=null?n(x.gaoKg):gao,relaveTotal:total,pctTotal:tri?total/tri:0,pctCHT:tri?(isHist&&x.chtKg!=null?n(x.chtKg):cht)/tri:0,pctGAO:tri?(isHist&&x.gaoKg!=null?n(x.gaoKg):gao)/tri:0,sheetTotal:isHist&&x.sheetTotal!=null?n(x.sheetTotal):sum(fields.sheet.map(x=>x[0])),surgicalTotal:isHist&&x.surgicalTotal!=null?n(x.surgicalTotal):sum(fields.surgical.map(x=>x[0])),privateRelave:priv}}
function normalizeState(s){const entries=(Array.isArray(s.entries)?s.entries:[]).map((x,i)=>({...x,id:stableId(x,i),savedAt:x.savedAt||x.createdAt||new Date().toISOString(),week:x.week||weekNo(x.date)}));return {...s,entries,overrides:s.overrides||{},deleted:(Array.isArray(s.deleted)?s.deleted:[]).filter(k=>k&&k!=='l:undefined')}}
function state(){try{return normalizeState(JSON.parse(localStorage.getItem(STORE)||'{}'))}catch{return {entries:[],overrides:{},deleted:[]}}}
function local(){return state().entries}
function rowKey(x,kind){return (kind==='h'?'h:':'l:')+(kind==='h'?(String(x.date)+':'+String(x.command||'')):stableId(x))}
function all(){const st=state(),map=new Map();historical.forEach(x=>{const k=rowKey(x,'h');if(!st.deleted.includes(k))map.set(k,{...x,...(st.overrides[k]||{}),__historical:true,__key:k})});st.entries.forEach(x=>{const k=rowKey(x,'l');if(!st.deleted.includes(k))map.set(k,{...x,...(st.overrides[k]||{}),__key:k})});return [...map.values()].map(calc).sort((a,b)=>String(a.date).localeCompare(String(b.date)))}
function updateEntry(key,x){const st=state();st.overrides[key]={...x};localStorage.setItem(STORE,JSON.stringify({...st,updatedAt:new Date().toISOString()}))}
function deleteEntry(key){const st=state();if(!st.deleted.includes(key))st.deleted.push(key);localStorage.setItem(STORE,JSON.stringify({...st,updatedAt:new Date().toISOString()}))}
function weekNo(date){const d=new Date(date+'T12:00:00'),jan=new Date(d.getFullYear(),0,1);return Math.ceil((((d-jan)/86400000)+jan.getDay()+1)/7)}
function saveEntry(x){const st=state();st.entries=Array.isArray(st.entries)?st.entries:[];st.entries.push({...x,id:stableId(x,st.entries.length),savedAt:x.savedAt||new Date().toISOString(),week:x.week||weekNo(x.date)});st.updatedAt=new Date().toISOString();localStorage.setItem(STORE,JSON.stringify(st))}
function wasteState(){try{const s=JSON.parse(localStorage.getItem(WASTE_STORE)||'{}');return {entries:Array.isArray(s.entries)?s.entries:[],deleted:Array.isArray(s.deleted)?s.deleted:[],updatedAt:s.updatedAt||''}}catch{return {entries:[],deleted:[],updatedAt:''}}}
function wasteRows(){const s=wasteState();return s.entries.filter(x=>!s.deleted.includes(x.id)).map(x=>wasteCalc(x)).sort((a,b)=>String(a.date).localeCompare(String(b.date)))}
function wasteCalc(x){
 const mtr=window.GAO_WASTE_MTR_VALUE.estimate(x);
 const kg=n(x.wasteKg),billed=n(x.billedValue),washed=n(x.washedKg);
 const calculatedValue=mtr.cents==null?null:mtr.cents/100;
 const billedRecorded=x.billedValue!=null&&String(x.billedValue).trim()!==''&&(billed>0||x.invoice||x.billingStatus==='VALIDADO');
 return {...x,mtr,wasteKg:kg,washedKg:washed,calculatedValue,billedRecorded,
  billingInputsReady:calculatedValue!==null&&billedRecorded,difference:calculatedValue===null?null:billed-calculatedValue,
  costPerWashedKg:washed&&billedRecorded?billed/washed:null,percentTriaged:n(x.totalSorted)?kg/n(x.totalSorted):null};
}
function saveWaste(x){const s=wasteState();s.entries.push({...x,id:x.id||crypto.randomUUID?.()||`waste-${Date.now()}-${s.entries.length}`,savedAt:x.savedAt||new Date().toISOString()});s.updatedAt=new Date().toISOString();localStorage.setItem(WASTE_STORE,JSON.stringify(s))}
function updateWaste(id,x){const s=wasteState();s.entries=s.entries.map(r=>r.id===id?{...r,...x,id}:r);s.updatedAt=new Date().toISOString();localStorage.setItem(WASTE_STORE,JSON.stringify(s))}
function deleteWaste(id){const s=wasteState();if(!s.deleted.includes(id))s.deleted.push(id);s.updatedAt=new Date().toISOString();localStorage.setItem(WASTE_STORE,JSON.stringify(s))}
async function confirmRemoteSave(label, key=STORE){try{if(!window.GAO_CHEM_DB_SYNC)throw Error('Serviço de sincronização indisponível');await window.GAO_CHEM_DB_SYNC(key);alert(label+' salvo e sincronizado com o banco.');return true}catch(e){console.error('[GAO Relave] Falha ao sincronizar',e);alert(label+' ficou salvo neste navegador, mas não foi confirmado no banco. Não feche esta tela; a sincronização será tentada novamente quando o banco estiver disponível.');return false}}
function css(){if(document.getElementById('rel122css'))return;const s=document.createElement('style');s.id='rel122css';s.textContent=`
#rel122{font-family:inherit;color:#082f55}.r122-tabs{display:flex;gap:8px;margin:0 0 18px}.r122-tabs button{border:1px solid #b8d4ea;background:#fff;color:#173f63;border-radius:10px;padding:10px 16px;font-weight:800;cursor:pointer}.r122-tabs button.active{background:#3193d0;color:#fff;border-color:#3193d0}.r122-card{background:#fff;border:1px solid #cfe0ed;border-radius:16px;padding:22px;margin-bottom:18px;box-shadow:0 10px 28px #163b5c0b}.r122-ey{font-size:12px;letter-spacing:2px;color:#0877bd;font-weight:900}.r122-card h2{margin:7px 0 5px;font-size:24px}.r122-sub{color:#547594}.r122-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-top:18px}.r122-kpi{border:1px solid #cfe0ed;border-radius:14px;padding:14px;background:#f9fcff}.r122-kpi span{display:block;color:#607f9c;font-size:12px}.r122-kpi strong{font-size:22px;display:block;margin-top:5px}.r122-kpi.good{background:#edf9f1;border-color:#b9e5c8}.r122-kpi.bad{background:#fff0f0;border-color:#f1bcbc}.r122-kpi.warn{background:#fff8e8;border-color:#f0d39a}.r122-kpi small{display:block;margin-top:5px;color:#5f7890}.r122-section-title{font-size:18px;margin:4px 0 10px}.r122-growth{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-top:12px}.r122-growth-card{border:1px solid #d5e4ef;border-radius:12px;padding:12px;background:#fff}.r122-growth-card b{display:block;font-size:17px;margin-top:4px}.r122-up{color:#c62828}.r122-down{color:#14823b}.r122-flat{color:#607f9c}.r122-sla-line{stroke:#d33;stroke-width:2;stroke-dasharray:7 5}.r122-form{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}.r122-form label,.r122-causes label{font-weight:800;font-size:13px}.r122-form input,.r122-form select,.r122-causes input{width:100%;box-sizing:border-box;margin-top:6px;border:1px solid #b9d3e8;border-radius:9px;padding:10px;background:#fff}.r122-groups{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:16px}.r122-group{border:1px solid #cfe0ed;border-radius:14px;padding:15px}.r122-group h3{margin:0 0 12px}.r122-causes{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.r122-auto{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:14px}.r122-auto div{padding:12px;border-radius:12px;background:#eef7ff}.r122-auto b{display:block;font-size:18px;margin-top:4px}.r122-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:16px}.r122-btn{border:0;border-radius:10px;padding:11px 18px;font-weight:900;cursor:pointer}.r128-edit,.r128-del{border:0;border-radius:7px;padding:6px 9px;font-weight:800;cursor:pointer;margin-right:5px}.r128-edit{background:#e8f4ff;color:#126ca8}.r128-del{background:#fff0f0;color:#c62828}.r122-primary{background:#2f92cf;color:#fff}.r122-table{width:100%;border-collapse:collapse;font-size:13px}.r122-table th{background:#1f5684;color:#fff;text-align:left;padding:10px;white-space:nowrap}.r122-table td{padding:9px 10px;border-bottom:1px solid #d8e5ef;white-space:nowrap}.r122-chart{height:250px;border:1px solid #d7e5ef;border-radius:14px;padding:10px;background:#fff}.r122-chart svg{width:100%;height:100%}.r122-two{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:14px}.r122-bar{display:grid;grid-template-columns:170px 1fr 70px;gap:8px;align-items:center;margin:8px 0}.r122-bar i{height:14px;background:#2f92cf;border-radius:7px;display:block}.r122-note{padding:11px 13px;background:#eef7ff;border-radius:10px;margin-top:12px;color:#365d7d}.r122-hide{display:none!important}.r122-grid6{grid-template-columns:repeat(5,minmax(0,1fr))}.r122-grid6 .r122-kpi:nth-child(4){grid-column:span 1}.r122-kpi strong{line-height:1.2}.r122-kpi:nth-child(4) strong{font-size:13px}.r122-legend{display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:4px}.r122-leg{border:0;background:transparent;opacity:.35;font-weight:800;cursor:pointer}.r122-leg.active{opacity:1}.r122-leg i{display:inline-block;width:11px;height:11px;border-radius:3px;background:var(--leg);margin-right:5px}.r122-donut{border:1px solid #d7e5ef;border-radius:14px;padding:14px;display:grid;grid-template-columns:180px 1fr;gap:15px;align-items:center}.r122-donut h3{grid-column:1/-1;margin:0}.r122-donut-ring{width:160px;height:160px;border-radius:50%;display:grid;place-items:center}.r122-donut-ring>div{width:100px;height:100px;border-radius:50%;background:white;display:flex;flex-direction:column;align-items:center;justify-content:center}.r122-donut-legend{display:grid;gap:9px}.r122-donut-legend span{font-size:12px}.r122-donut-legend i{width:10px;height:10px;border-radius:50%;display:inline-block;margin-right:7px}.r122-inner{margin:0;box-shadow:none}.r122-type-tabs{display:flex;gap:6px;margin:10px 0}.r122-type-tabs button{border:1px solid #bdd5e8;background:#fff;border-radius:8px;padding:8px 12px;font-weight:800;cursor:pointer}.r122-type-tabs button.active{background:#247fc0;color:#fff}.r122-cause-row{display:grid;grid-template-columns:1fr 100px 70px;padding:8px 4px;border-bottom:1px solid #e2ebf2}.r122-cause-row em{font-style:normal;text-align:right}.r122-chart{position:relative;min-height:285px}.r122-chart circle{pointer-events:all;cursor:crosshair}.r122-chart circle:hover{opacity:1!important;stroke:#fff;stroke-width:2}.r122-tooltip{position:fixed;z-index:999999;background:#082f55;color:#fff;padding:9px 11px;border-radius:9px;font-size:12px;font-weight:800;box-shadow:0 8px 24px #0003;pointer-events:none;display:none;white-space:nowrap}.r122-leg{padding:7px 10px!important;border:1px solid #c9ddec!important;border-radius:9px!important;background:#fff!important;opacity:.45!important}.r122-leg.active{opacity:1!important;box-shadow:0 2px 7px #163b5c16}.r122-leg:not(.active){text-decoration:line-through}.r122-type-tabs button{transition:.15s}.r122-type-tabs button:hover,.r122-leg:hover{transform:translateY(-1px)}@media(max-width:1200px){.r122-grid6{grid-template-columns:repeat(2,1fr)}}/* V124 — arquitetura aprovada: painel executivo compacto */
#rel122{max-width:none!important;width:100%!important}.r122-tabs{margin:0 0 10px!important}.r122-tabs button{padding:7px 12px!important;font-size:12px!important;border-radius:7px!important}.r122-card{padding:12px!important;margin-bottom:10px!important;border-radius:10px!important;box-shadow:none!important}.r122-ey{font-size:9px!important;letter-spacing:1.2px!important}.r122-card h2{font-size:16px!important;margin:4px 0!important}.r122-sub{font-size:11px!important}.r122-grid{gap:7px!important;margin-top:8px!important}.r122-grid6{grid-template-columns:1fr 1fr 1.15fr 1.55fr 1fr!important}.r122-kpi{padding:9px!important;border-radius:8px!important;min-height:64px!important}.r122-kpi span{font-size:9px!important}.r122-kpi strong{font-size:17px!important;margin-top:3px!important}.r122-kpi small{font-size:9px!important;margin-top:3px!important}.r122-kpi:nth-child(4) strong{font-size:10px!important}.r122-two{gap:8px!important;margin-top:8px!important}.r122-chart{height:190px!important;min-height:190px!important;padding:8px!important;border-radius:8px!important;font-size:11px!important}.r122-chart svg{height:150px!important}.r122-legend{gap:4px!important;margin-top:1px!important}.r122-leg{padding:3px 6px!important;font-size:9px!important;border-radius:5px!important}.r122-leg i{width:8px!important;height:8px!important}.r122-growth{gap:6px!important;margin-top:7px!important}.r122-growth-card{padding:8px!important;border-radius:7px!important}.r122-growth-card span,.r122-growth-card small{font-size:9px!important}.r122-growth-card b{font-size:13px!important}.r122-donut{padding:8px!important;border-radius:8px!important;grid-template-columns:115px 1fr!important;gap:8px!important}.r122-donut h3,.r122-inner h3,.r122-card h3{font-size:12px!important;margin:0 0 5px!important}.r122-donut-ring{width:105px!important;height:105px!important}.r122-donut-ring>div{width:64px!important;height:64px!important;font-size:8px!important}.r122-donut-legend{gap:4px!important}.r122-donut-legend span{font-size:8px!important}.r122-type-tabs{gap:3px!important;margin:5px 0!important}.r122-type-tabs button{padding:5px 7px!important;font-size:9px!important;border-radius:5px!important}.r122-cause-row{grid-template-columns:1fr 75px 50px!important;padding:4px 2px!important;font-size:9px!important}.r122-bar{grid-template-columns:105px 1fr 60px!important;gap:5px!important;margin:4px 0!important;font-size:9px!important}.r122-bar i{height:9px!important}.r122-table{font-size:8px!important}.r122-table th,.r122-table td{padding:5px 6px!important}.r122-filterbar{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:-2px 0 9px}.r122-filterbar .left{display:flex;gap:6px}.r122-filterbar button{border:1px solid #bfd7e9;background:#fff;border-radius:6px;padding:6px 9px;font-size:10px;font-weight:800;color:#17476f}.r122-filterbar button.active{background:#2f92cf;color:#fff}.r122-filterbar .filters{display:flex;gap:7px;align-items:center}.r122-filterbar label{font-size:9px;font-weight:800}.r122-filterbar select{border:1px solid #bfd7e9;border-radius:6px;padding:5px 8px;font-size:9px}.r122-num{display:inline-grid;place-items:center;width:16px;height:16px;border-radius:4px;background:#ef3b2d;color:#fff;font-size:9px;font-weight:900;margin-right:5px}.r122-card[data-block]{position:relative}.r122-card[data-block]>.r122-ey:first-child:before{content:attr(data-block);display:inline-grid;place-items:center;width:16px;height:16px;border-radius:4px;background:#ef3b2d;color:#fff;margin-right:6px;font-size:9px}.r122-tooltip{font-size:10px!important;padding:6px 8px!important}.r122-point{opacity:.001!important}
@media(max-width:1200px){.r122-grid6{grid-template-columns:repeat(5,minmax(0,1fr))!important}}@media(max-width:1000px){.r122-grid,.r122-form,.r122-growth{grid-template-columns:repeat(2,1fr)}.r122-groups,.r122-two{grid-template-columns:1fr}.r122-grid6{grid-template-columns:repeat(2,1fr)!important}}`;
s.textContent += `
/* V126 DEFINITIVO */
#rel122{width:100%!important;max-width:1240px!important;margin:12px auto 34px!important;zoom:1!important;transform:none!important;box-sizing:border-box!important;font-size:11px!important}
#rel122 .r122-filterbar{display:flex!important;align-items:center!important;justify-content:space-between!important;margin:0 0 8px!important;min-height:30px!important}#rel122 .r122-filterbar .left{display:flex!important;gap:5px!important}#rel122 .r122-filterbar button{padding:6px 10px!important;font-size:10px!important}#rel122 .r122-filterbar .filters{display:flex!important;gap:7px!important;font-size:9px!important}#rel122 .r122-filterbar select{height:28px!important;font-size:9px!important}
#rel122 .r122-card{padding:10px!important;margin:0 0 8px!important;border-radius:8px!important;box-shadow:none!important;overflow:hidden!important}#rel122 .r122-ey{font-size:9px!important;letter-spacing:1.1px!important;margin:0 0 6px!important}#rel122 .r122-card h2{font-size:14px!important;margin:2px 0 6px!important}#rel122 h3{font-size:11px!important;margin:3px 0 6px!important}
#rel122 .r122-grid{gap:6px!important;margin-top:6px!important}#rel122 .r122-grid6{display:grid!important;grid-template-columns:1.02fr 1.05fr 1.12fr 1.6fr 1.05fr!important}#rel122 .r122-kpi{min-height:58px!important;padding:8px!important;border-radius:7px!important}#rel122 .r122-kpi span{font-size:8px!important}#rel122 .r122-kpi strong{font-size:15px!important;margin-top:2px!important}#rel122 .r122-kpi small{font-size:8px!important;line-height:1.25!important;margin-top:2px!important}#rel122 .r122-grid6 .r122-kpi:nth-child(4) strong{font-size:9px!important;line-height:1.35!important}
#rel122 .r122-two{display:grid!important;grid-template-columns:1fr 1fr!important;gap:7px!important;margin-top:7px!important}#rel122 .r122-chart{height:170px!important;min-height:170px!important;padding:7px!important;border-radius:7px!important}#rel122 .r122-chart svg{height:132px!important;width:100%!important}#rel122 .r122-legend{gap:3px!important;margin-top:0!important}#rel122 .r122-leg{padding:2px 5px!important;font-size:8px!important}#rel122 .r122-leg i{width:7px!important;height:7px!important}
#rel122 [data-block="4"] .r122-grid{grid-template-columns:repeat(4,1fr)!important}#rel122 [data-block="4"] .r122-kpi{min-height:52px!important}#rel122 .r122-donut{min-height:170px!important;padding:8px!important;grid-template-columns:125px 1fr!important;gap:8px!important}#rel122 .r122-donut-ring{width:112px!important;height:112px!important}#rel122 .r122-donut-ring>div{width:70px!important;height:70px!important;font-size:8px!important}#rel122 .r122-donut-legend{gap:4px!important}#rel122 .r122-donut-legend span{font-size:8px!important}
#rel122 .r122-growth{display:grid!important;grid-template-columns:repeat(4,1fr)!important;gap:6px!important;margin-top:5px!important}#rel122 .r122-growth-card{padding:7px!important;min-height:48px!important}#rel122 .r122-growth-card b{font-size:13px!important;margin-top:2px!important}#rel122 .r122-growth-card span,#rel122 .r122-growth-card small{font-size:8px!important}#rel122 .r122-inner{padding:8px!important;margin:0!important;min-height:175px!important}#rel122 .r122-type-tabs{gap:3px!important;margin:5px 0!important}#rel122 .r122-type-tabs button{padding:4px 7px!important;font-size:8px!important}#rel122 .r122-cause-row{grid-template-columns:1fr 75px 50px!important;padding:3px 2px!important;font-size:8px!important}#rel122 .r122-bar{grid-template-columns:90px 1fr 58px!important;gap:5px!important;margin:5px 0!important;font-size:8px!important}#rel122 .r122-bar i{height:8px!important}
#rel122 [data-block="10"] .r122-chart{height:190px!important;min-height:190px!important}#rel122 .r122-table{font-size:8px!important}#rel122 .r122-table th{padding:5px!important}#rel122 .r122-table td{padding:4px 5px!important}#rel122 .r122-tooltip{font-size:10px!important;padding:7px 8px!important}
@media(max-width:1050px){#rel122{margin-left:0!important;margin-right:0!important}#rel122 .r122-two{grid-template-columns:1fr 1fr!important}#rel122 .r122-grid6{grid-template-columns:1.02fr 1.05fr 1.12fr 1.6fr 1.05fr!important}}
`;
s.textContent += `
/* V127 - arquitetura literal do croqui aprovado */
#rel122{max-width:1310px!important;width:calc(100% - 18px)!important;margin:8px auto 28px!important;font-size:12px!important;zoom:1!important}
#rel122 .r127-filter{margin-bottom:7px!important}.r127-board{display:flex;flex-direction:column;gap:7px}.r127-board section,.r127-box{box-sizing:border-box}.r127-kpis,.r127-row{border:1px solid #c9ddec;border-radius:8px;background:#fff;padding:7px}.r127-title{grid-column:1/-1;font-size:10px;font-weight:900;color:#0877bd;letter-spacing:.5px}.r127-title b,.r127-box h3>b{display:inline-grid;place-items:center;background:#ef2d2d;color:#fff;border-radius:5px;width:20px;height:20px;margin-right:5px}.r127-kpis{display:grid;grid-template-columns:1.02fr 1.05fr 1.12fr 1.8fr 1.02fr;gap:7px}.r127-kpi{position:relative;border:1px solid #c9ddec;border-radius:7px;padding:9px;min-height:90px;background:#fbfdff}.r127-kpi.bad{background:#fff1f1;border-color:#f2b9b9}.r127-kpi.good{background:#effaf3;border-color:#b7e2c5}.r127-kpi span{font-size:10px;font-weight:800}.r127-kpi strong{display:block;font-size:23px;line-height:1.1;margin:7px 0 4px}.r127-kpi small{font-size:10px;line-height:1.55}.r127-kpi em{position:absolute;right:8px;top:8px;background:#ffd7d7;color:#d51e1e;border-radius:12px;padding:3px 6px;font-size:8px;font-weight:900;font-style:normal}.r127-contrib .r127-stack{display:flex;height:21px;border-radius:4px;overflow:hidden;margin:11px 0 8px}.r127-contrib .r127-stack i{display:block}.r127-contrib small{line-height:1.65}.r127-row{display:grid;gap:7px;padding:0;border:0;background:transparent}.r127-row.two{grid-template-columns:1fr 1fr}.r127-row.three{grid-template-columns:.92fr 1.25fr 1.28fr}.r127-row.type{grid-template-columns:1.15fr 1fr}.r127-row.bottom{grid-template-columns:.9fr 1.15fr 1.2fr}.r127-box{border:1px solid #c9ddec;border-radius:8px;background:#fff;padding:7px;min-width:0}.r127-box h3{font-size:11px!important;margin:0 0 5px!important;color:#082f55}.r127-box .r122-chart{border:0!important;padding:0!important;height:195px!important;min-height:195px!important}.r127-box .r122-chart>b{display:none}.r127-box .r122-chart svg{height:160px!important}.r127-dual{display:grid;grid-template-columns:1fr 1fr;gap:7px;height:195px}.r127-owner{border-radius:8px;padding:12px;display:flex;flex-direction:column;justify-content:center}.r127-owner.cht{background:#fff0f0;border:1px solid #f4b8b8}.r127-owner.gao{background:#effaf3;border:1px solid #b8e4c7}.r127-owner span{font-weight:900}.r127-owner strong{font-size:23px;margin:8px 0}.r127-owner small{font-size:10px;line-height:1.7}.up{color:#e32929!important;font-style:normal;font-weight:900}.down{color:#0a9a4b!important;font-style:normal;font-weight:900}.r127-box .r122-donut{border:0!important;min-height:195px!important;height:195px!important;padding:4px!important;grid-template-columns:155px 1fr!important}.r127-box .r122-donut-ring{width:145px!important;height:145px!important}.r127-box .r122-donut-ring>div{width:92px!important;height:92px!important}.r127-box .r122-donut-legend span{font-size:10px!important}.r127-typecards{display:grid;grid-template-columns:repeat(4,1fr);gap:7px}.r127-type{border:1px solid color-mix(in srgb,var(--c) 30%,#fff);background:#fff;border-radius:7px;padding:9px;text-align:left;cursor:pointer;opacity:.38}.r127-type.active{opacity:1;background:color-mix(in srgb,var(--c) 5%,#fff)}.r127-type span{font-size:10px;font-weight:900;color:#173f63}.r127-type strong{display:block;font-size:18px;margin:5px 0}.r127-type small{font-size:9px;line-height:1.45}.r127-box .r122-type-tabs{margin:3px 0 5px!important}.r127-box #r122-cause-detail{font-size:9px}.r127-row.bottom>.r127-box{min-height:205px}.r127-row.bottom .r122-bar{grid-template-columns:72px 1fr 72px!important;margin:4px 0!important;font-size:9px!important}.r127-row.bottom .r122-bar i{height:10px!important}.r127-row.bottom .r122-chart{height:175px!important;min-height:175px!important}.r127-row.bottom .r122-chart svg{height:140px!important}.r127-row.bottom .r122-table{font-size:8px!important}.r127-row.bottom .r122-table th{padding:5px 4px!important}.r127-row.bottom .r122-table td{padding:5px 4px!important}.r127-more{display:block;text-align:right;margin-top:8px;color:#0877bd;font-size:9px;font-weight:800}.r122-point{opacity:.001!important;pointer-events:all!important}.r122-tooltip{z-index:999999!important} .r122-chart rect.r122-point{opacity:1!important} .r127-type{color:#082f55!important} .r127-type span,.r127-type strong,.r127-type small{color:#082f55!important} .r127-type .up{color:#b91c1c!important}.r127-type .down{color:#087a38!important} .r127-type.active{opacity:1!important;background:color-mix(in srgb,var(--c) 16%,#fff)!important}.r127-type:not(.active){opacity:.42!important}
@media(max-width:1150px){.r127-row.two{grid-template-columns:1fr 1fr!important}.r127-row.three{grid-template-columns:.92fr 1.25fr 1.28fr!important}.r127-row.type{grid-template-columns:1.15fr 1fr!important}.r127-row.bottom{grid-template-columns:.9fr 1.15fr 1.2fr!important}.r127-kpis{grid-template-columns:1.02fr 1.05fr 1.12fr 1.8fr 1.02fr!important}}
`;
s.textContent += `
/* O painel de compras pode ser remontado após a abertura do Relave. */
body:has(#rel122) #chem-v87{display:none!important}
body:has(#rel122) [data-relave-tab]{background:#3193d0!important;color:#fff!important}
body:has(#rel122) .module-tabs .active:not([data-relave-tab]),
body:has(#rel122) nav .active:not([data-relave-tab]){background:transparent!important;color:#54708e!important}
body:has(#rel122) #chem-v73-period,
body:has(#rel122) #chem-v71-history,
body:has(#rel122) #chem-v71-dashboard{display:none!important}
#rel122 .r132-month-grid{grid-template-columns:repeat(5,minmax(0,1fr))!important}
#rel122 .r132-month-types{grid-template-columns:repeat(4,minmax(0,1fr))!important}
#rel122 .r122-filterbar .filters{flex-wrap:wrap;justify-content:flex-end}
@media(max-width:1000px){#rel122 .r132-month-grid,#rel122 .r132-month-types{grid-template-columns:repeat(2,minmax(0,1fr))!important}}
@media(max-width:700px){
 #rel122{width:100%!important;min-width:0!important}
 #rel122 .r122-filterbar,#rel122 .r122-filterbar .left,#rel122 .r122-tabs{flex-wrap:wrap!important;gap:8px!important}
 #rel122 .r122-filterbar .filters{justify-content:flex-start}
 #rel122 .r122-two,#rel122 .r122-groups,#rel122 .r127-row{grid-template-columns:minmax(0,1fr)!important}
 #rel122 .r122-grid,#rel122 .r122-grid6,#rel122 .r127-kpis,#rel122 .r122-form{grid-template-columns:repeat(2,minmax(0,1fr))!important}
 #rel122 .r122-kpi strong{overflow-wrap:anywhere}
}

`;document.head.appendChild(s)}
function wasteCss(){if(document.getElementById('waste-v1-css'))return;const s=document.createElement('style');s.id='waste-v1-css';s.textContent=`
body:has(#rel122) [data-r122-hidden="1"],body:has(#rel122) #chemical-history,body:has(#rel122) #gao-chemical-history-stable{display:none!important}.waste-card{background:#fff;border:1px solid #cfe0ed;border-radius:10px;padding:12px;margin:0 0 8px;box-shadow:none}.waste-ey{font-size:9px;letter-spacing:1.1px;color:#0877bd;font-weight:900;margin-bottom:6px}.waste-card h2{font-size:15px;margin:2px 0 6px;color:#082f55}.waste-sub{font-size:11px;color:#547594}.waste-tabs{display:flex;gap:5px;flex-wrap:wrap;margin:0 0 8px}.waste-tabs button{border:1px solid #bfd7e9;background:#fff;color:#17476f;border-radius:6px;padding:6px 9px;font-size:10px;font-weight:800;cursor:pointer}.waste-tabs button.active,.waste-primary{background:#2f92cf!important;color:#fff!important;border-color:#2f92cf!important}.waste-form{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-top:8px}.waste-form label{font-size:10px;font-weight:800;color:#244e70}.waste-form input,.waste-form select,.waste-form textarea{width:100%;box-sizing:border-box;margin-top:4px;border:1px solid #b9d3e8;border-radius:7px;padding:8px;background:#fff;font:inherit}.waste-form textarea{min-height:56px;resize:vertical}.waste-section{border:1px solid #d7e5ef;border-radius:8px;padding:8px;margin-top:8px}.waste-section h3{font-size:11px;margin:0 0 5px;color:#082f55}.waste-auto{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-top:8px}.waste-auto div{border:1px solid #d7e5ef;border-radius:7px;padding:8px;background:#f8fbfe}.waste-auto span{font-size:9px;color:#547594;display:block}.waste-auto b{font-size:15px;color:#082f55;display:block;margin-top:3px}.waste-actions{display:flex;justify-content:flex-end;gap:6px;margin-top:9px}.waste-btn{border:0;border-radius:7px;padding:8px 12px;font-size:10px;font-weight:900;cursor:pointer;background:#edf5fb;color:#17476f}.waste-table{width:100%;border-collapse:collapse;font-size:9px}.waste-table th{background:#1f5684;color:#fff;padding:6px;text-align:left;white-space:nowrap}.waste-table td{padding:6px;border-bottom:1px solid #d8e5ef;white-space:nowrap}.waste-status{font-weight:900;border-radius:5px;padding:3px 5px;background:#fff4d6;color:#8a5a00}.waste-ok{background:#e7f8ee;color:#13733c}.waste-bad{background:#ffe7e7;color:#a32323}.waste-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:7px;margin-top:8px}.waste-kpi{border:1px solid #cfe0ed;border-radius:8px;padding:9px;background:#fbfdff}.waste-kpi span{display:block;color:#547594;font-size:9px}.waste-kpi strong{display:block;color:#082f55;font-size:18px;margin-top:4px}.waste-note{font-size:10px;line-height:1.4;padding:8px;border-radius:7px;background:#eef7ff;color:#365d7d;margin-top:8px}@media(max-width:1000px){.waste-form{grid-template-columns:repeat(2,1fr)}.waste-grid{grid-template-columns:repeat(2,1fr)}}@media(max-width:600px){.waste-form,.waste-auto,.waste-grid{grid-template-columns:1fr}}
`;document.head.appendChild(s)}
function findChemicalTabs(){
 const candidates=[...document.querySelectorAll('.gao-main button,.gao-main a')];
 const hist=candidates.find(e=>(e.textContent||'').trim()==='Histórico');
 if(!hist)return null;
 let bar=hist.parentElement;
 for(let i=0;i<4&&bar;i++,bar=bar.parentElement){
   const txt=bar.textContent||'';
   if(txt.includes('Painel')&&txt.includes('Lançamento')&&txt.includes('Inventário')&&txt.includes('Sugestão de compra')) return {bar,hist};
 }
 return null;
}
function ensureTab(){
 const hit=findChemicalTabs(); if(!hit)return;
 const {bar,hist}=hit;
 if(bar.querySelector('[data-relave-tab]'))return;
 const tag=hist.tagName==='A'?'a':'button', b=document.createElement(tag);
 b.dataset.relaveTab='1'; b.textContent='Relave';
 if(tag==='button')b.type='button'; else b.href=ROUTE;
 b.className=String(hist.className||'').replace(/\bactive\b/g,'').trim();
 b.style.cssText='border:0;background:transparent;padding:10px 14px;font-weight:800;color:#54708e;cursor:pointer;border-radius:10px;text-decoration:none';
 b.onclick=e=>{e.preventDefault();e.stopPropagation();openRelave();};
 hist.after(b);
}
function isWasteRoute(){return ['/quimicos','/quimicos/relave'].includes(location.pathname.replace(/\/+$/,''))&&['#residuos','#residuos-novo','#residuos-historico'].includes(location.hash)}
function isRelaveRoute(){return location.pathname===ROUTE||location.hash===HASH||isWasteRoute()}
function openWaste(tab='dash'){try{window.history.replaceState(window.history.state,'','/quimicos'+location.search+(tab==='launch'?'#residuos-novo':tab==='hist'?'#residuos-historico':'#residuos'))}catch{}mount(true);}
function relaveUrl(){return ROUTE+(location.search||'')}
function openRelave(){
 try{window.history.replaceState({gaoRelave:true},'',relaveUrl())}catch{}
 mounted=false;
 setTimeout(()=>mount(true),0);
}
function restoreChemicalContent(){
 document.querySelectorAll('[data-r122-hidden="1"]').forEach(el=>{el.style.display=el.dataset.r122Display||'';delete el.dataset.r122Hidden;delete el.dataset.r122Display});
 document.querySelectorAll('[data-relave-tab]').forEach(el=>{el.classList.remove('active');el.style.background='transparent';el.style.color='#54708e'});
 const host=document.getElementById('rel122');
 if(host){disposeRelaveOperation?.();disposeRelaveOperation=null;host.remove()}
 mounted=false;
}
function getMountPoint(){
 const main=document.querySelector('.gao-main');
 if(!main||main.classList.contains('ga-route-denied')||main.querySelector('[data-access-denied]'))return null;
 return main;
}
function isolateRelave(main,host){
 for(const child of main.children){
  if(child===host||child.dataset.r122Hidden==='1')continue;
  child.dataset.r122Hidden='1';
  child.dataset.r122Display=child.style.display||'';
  child.style.display='none';
 }
}
function lineChart(points,series,label,target=null,interactive=true){
 if(!points.length)return '<div class="r122-chart">Sem dados.</div>';
 const W=760,H=220,left=48,right=18,top=16,bottom=34,plotW=W-left-right,plotH=H-top-bottom;
 const percent=series.every(z=>z.percent===true),allVals=series.flatMap(z=>points.map(x=>n(x[z.key]))).concat(target==null?[]:[target]);
 const max=percent?Math.max(.05,Math.ceil(Math.max(...allVals,0)*100)/100):Math.max(...allVals,1);
 const xpos=i=>left+plotW*(i/Math.max(1,points.length-1)),ypos=v=>top+plotH*(1-n(v)/max);
 const xy=key=>points.map((x,i)=>[xpos(i),ypos(x[key])]);
 const colors=['#247fc0','#12a150','#f59e0b','#8b5cf6','#e53935'];
 const yTicks=percent?Array.from({length:Math.round(max*100)+1},(_,i)=>{const y=ypos(i/100);return `<line x1="${left}" y1="${y}" x2="${W-right}" y2="${y}" stroke="#e6eef5"/><text x="${left-7}" y="${y+4}" font-size="10" text-anchor="end" fill="#547594">${i}%</text>`}).join(''):'';
 const step=Math.ceil(points.length/10),xTicks=points.map((x,i)=>i%step===0||i===points.length-1?`<text x="${xpos(i)}" y="${H-8}" font-size="10" text-anchor="${i===points.length-1?'end':'middle'}">${esc(x.label)}</text>`:'').join('');
 return `<div class="r122-chart"><b>${label}</b><svg viewBox="0 0 ${W} ${H}">${yTicks}<line x1="${left}" y1="${H-bottom}" x2="${W-right}" y2="${H-bottom}" stroke="#aac4d8"/>${target==null?'':`<line class="r122-sla-line" x1="${left}" y1="${ypos(target)}" x2="${W-right}" y2="${ypos(target)}"/><text x="${W-right}" y="${ypos(target)-5}" text-anchor="end" font-size="10" fill="#b71c1c">Meta 2,50%</text>`}${series.map((z,si)=>{const pts=xy(z.key),path=pts.map((p,i)=>(i?'L':'M')+p[0].toFixed(1)+','+p[1].toFixed(1)).join(''),color=z.color||colors[si%colors.length];return `<g class="r122-series" data-series="${z.key}"><path d="${path}" fill="none" stroke="${color}" stroke-width="3"/>${pts.map((p,i)=>`<circle class="r122-point" cx="${p[0]}" cy="${p[1]}" r="7" fill="${color}" opacity="0.03" data-tip="Semana ${points[i].week} • ${esc(z.name)}: ${z.percent?pct(n(points[i][z.key])):fmt(n(points[i][z.key]))+(z.unit||' kg')} • Triado: ${fmt(points[i].totalSorted)} kg"></circle>`).join('')}</g>`}).join('')}${xTicks}</svg>${interactive?`<div class="r122-legend">${series.map((z,i)=>`<button class="r122-leg active" data-toggle-series="${z.key}" style="--leg:${z.color||colors[i%colors.length]}"><i></i>${esc(z.name)}</button>`).join('')}${series.length>1?'<button class="r122-leg active" data-toggle-all="1"><i style="background:#607f9c"></i>Todos</button>':''}</div>`:''}</div>`
}
function weekly(rows){const m=new Map();rows.forEach(r=>{const k=r.week||weekNo(r.date);const q=m.get(k)||{week:k,totalSorted:0,relaveTotal:0,chtKg:0,gaoKg:0,sheetTotal:0,surgicalTotal:0,otherRelave:0,privateRelave:0};['totalSorted','relaveTotal','chtKg','gaoKg','sheetTotal','surgicalTotal','otherRelave','privateRelave'].forEach(f=>q[f]+=n(r[f]));m.set(k,q)});return [...m.values()].sort((a,b)=>a.week-b.week).map(x=>({...x,label:'S'+x.week,pct:x.totalSorted?x.relaveTotal/x.totalSorted:0,chtPct:x.totalSorted?x.chtKg/x.totalSorted:0,gaoPct:x.totalSorted?x.gaoKg/x.totalSorted:0,sheetPct:x.totalSorted?x.sheetTotal/x.totalSorted:0,surgicalPct:x.totalSorted?x.surgicalTotal/x.totalSorted:0,otherPct:x.totalSorted?x.otherRelave/x.totalSorted:0,privatePct:x.totalSorted?x.privateRelave/x.totalSorted:0}))}
function isConsistentWeek(x){return n(x.totalSorted)>0&&n(x.relaveTotal)<=n(x.totalSorted)&&n(x.pct)<=0.2}
function defaultWeek(allW,current){const selected=allW.find(x=>x.week===Number(current));if(selected&&isConsistentWeek(selected))return selected.week;return (allW.filter(isConsistentWeek).at(-1)||allW.at(-1)||{}).week}
function variation(cur,prev){if(!prev)return cur?100:0;return (cur-prev)/prev*100}
function growthCard(label,cur,prev,unit='kg'){const v=variation(cur,prev),cls=v>0.5?'r122-up':v<-0.5?'r122-down':'r122-flat',arrow=v>0.5?'▲':v<-0.5?'▼':'•';return `<div class="r122-growth-card"><span>${esc(label)}</span><b>${fmt(cur)} ${unit}</b><small class="${cls}">${arrow} ${fmt(Math.abs(v),1)}% vs semana anterior</small></div>`}
function barChart(points,key,label){
 if(!points.length)return '<div class="r122-chart r127-chart">Sem dados.</div>';
 const W=760,H=220,pad=34,max=Math.max(...points.map(x=>n(x[key])),1), bw=Math.max(5,Math.min(18,(W-pad*2)/points.length*.58));
 const bars=points.map((x,i)=>{const px=pad+(W-pad*2)*(i/(Math.max(1,points.length-1))),v=n(x[key]),h=(H-pad*2)*(v/max),y=H-pad-h;return `<rect class="r122-point" x="${(px-bw/2).toFixed(1)}" y="${y.toFixed(1)}" width="${bw}" height="${h.toFixed(1)}" rx="2" fill="#2488d8" data-tip="Semana ${x.week} • Relave: ${fmt(v)} kg • Triado: ${fmt(x.totalSorted)} kg • % Relave: ${pct(x.pct||0)}"></rect>`}).join('');
 return `<div class="r122-chart r127-chart"><b>${label}</b><svg viewBox="0 0 ${W} ${H}"><line x1="${pad}" y1="${H-pad}" x2="${W-pad}" y2="${H-pad}" stroke="#aac4d8"/>${bars}${points.map((x,i)=>(i%Math.ceil(points.length/10)===0||i===points.length-1)?`<text x="${pad+(W-pad*2)*(i/(Math.max(1,points.length-1)))}" y="${H-8}" font-size="10" text-anchor="middle">S${x.week}</text>`:'').join('')}</svg><div class="r122-legend"><button class="r122-leg active"><i style="background:#2488d8"></i>Kg de relave</button></div></div>`
}
function monthlyDashboard(rows){
 const months=[...new Set(rows.map(r=>String(r.date||'').slice(0,7)).filter(x=>/^\d{4}-\d{2}$/.test(x)))].sort();
 if(!months.includes(dashboardMonth))dashboardMonth=months.at(-1)||'';
 const selected=rows.filter(r=>String(r.date||'').startsWith(dashboardMonth+'-'));
 const totals={};['totalSorted','relaveTotal','chtKg','gaoKg','sheetTotal','surgicalTotal','otherRelave','privateRelave'].forEach(k=>totals[k]=selected.reduce((sum,r)=>sum+n(r[k]),0));
 const rate=totals.totalSorted?totals.relaveTotal/totals.totalSorted:0,perWeek=weekly(selected);
 const monthName=dashboardMonth?new Date(dashboardMonth+'-01T12:00:00').toLocaleDateString('pt-BR',{month:'long',year:'numeric'}):'sem dados';
 return `<div class="r122-filterbar r127-filter"><div class="left"><button data-mode-week>Comparação semanal</button><button class="active">Fechamento mensal</button><button data-quick-launch>Novo lançamento</button><button data-quick-hist>Histórico</button></div><div class="filters"><label>Mês: <select id="r132-month">${months.map(m=>`<option value="${m}" ${m===dashboardMonth?'selected':''}>${new Date(m+'-01T12:00:00').toLocaleDateString('pt-BR',{month:'long',year:'numeric'})}</option>`).join('')}</select></label></div></div>
 <div class="r122-card"><div class="r122-ey">FECHAMENTO MENSAL • ${esc(monthName.toUpperCase())}</div><h2>Resumo do Relave</h2><div class="r122-sub">Consulta calculada pelos lançamentos do mês. Edições no histórico atualizam este resumo automaticamente.</div>
 <div class="r122-grid r132-month-grid"><div class="r122-kpi"><span>Triado no mês</span><strong>${fmt(totals.totalSorted)} kg</strong></div><div class="r122-kpi"><span>Relave total</span><strong>${fmt(totals.relaveTotal)} kg</strong></div><div class="r122-kpi ${rate>.025?'bad':'good'}"><span>% Relave • meta ≤ 2,50%</span><strong>${pct(rate)}</strong></div><div class="r122-kpi"><span>CHT / GAO</span><strong>${fmt(totals.chtKg)} / ${fmt(totals.gaoKg)} kg</strong></div><div class="r122-kpi"><span>Registros no mês</span><strong>${selected.length}</strong></div></div>
 <h3 style="margin-top:20px">Composição por tipo</h3><div class="r122-grid r132-month-types">${[['Lençol','sheetTotal'],['Cirúrgico','surgicalTotal'],['Outros','otherRelave'],['Privativos','privateRelave']].map(([label,key])=>`<div class="r122-kpi"><span>${label}</span><strong>${fmt(totals[key])} kg</strong></div>`).join('')}</div>
 <h3 style="margin-top:20px">Semanas com lançamentos no mês</h3><div style="overflow:auto"><table class="r122-table"><thead><tr><th>Semana</th><th>Triado</th><th>Relave</th><th>% Relave</th><th>CHT</th><th>GAO</th></tr></thead><tbody>${perWeek.map(w=>`<tr><td>${w.week}</td><td>${fmt(w.totalSorted)} kg</td><td>${fmt(w.relaveTotal)} kg</td><td>${pct(w.pct)}</td><td>${fmt(w.chtKg)} kg</td><td>${fmt(w.gaoKg)} kg</td></tr>`).join('')||'<tr><td colspan="6">Sem lançamentos para este mês.</td></tr>'}</tbody></table></div></div>`
}
function dashboard(){
 const rows=all().filter(r=>n(r.totalSorted)>0); if(dashboardMode==="monthly")return monthlyDashboard(rows); const allW=weekly(rows); dashboardWeek=defaultWeek(allW,dashboardWeek); const w=allW.filter(x=>x.week<=Number(dashboardWeek)); const last=w.find(x=>x.week===Number(dashboardWeek))||w.at(-1)||{}, idx=allW.findIndex(x=>x.week===last.week), previous=(idx>0?allW[idx-1]:{})||{}, prev=allW.find(x=>x.week===Number(comparisonWeek))||previous, target=.025,delta=(last.pct||0)-target,trend=variation(last.pct||0,prev.pct||0),sla=(last.pct||0)<=target;
 const types=[['Lençol',n(last.sheetTotal),'sheetTotal','#2488d8'],['Cirúrgico',n(last.surgicalTotal),'surgicalTotal','#10a45a'],['Outros',n(last.otherRelave),'otherRelave','#ff9800'],['Privativos',n(last.privateRelave),'privateRelave','#9333ea']], totalTypes=types.reduce((a,x)=>a+x[1],0);
 const typeVar=types.map(x=>[x[0],variation(x[1],n(prev[x[2]])),x[1]]).sort((a,b)=>Math.abs(b[1])-Math.abs(a[1])), mv=typeVar[0]||['—',0,0];
 const causes=[...fields.surgical.map(x=>[x[0],x[1]]),...fields.sheet.map(x=>[x[0],x[1]])].map(([k,l])=>[l,rows.reduce((a,r)=>a+n(r[k]),0)]).sort((a,b)=>b[1]-a[1]).slice(0,8),mx=Math.max(...causes.map(x=>x[1]),1);
 const pctKey={sheetTotal:'sheetPct',surgicalTotal:'surgicalPct',otherRelave:'otherPct',privateRelave:'privatePct'}; const typeSeries=types.map(x=>({key:pctKey[x[2]],name:x[0],color:x[3],percent:true,unit:''}));
 const icons=['👕','🩺','▥','●'];
 return `<div class="r122-filterbar r127-filter"><div class="left"><button class="active">Comparação semanal</button><button data-mode-month>Fechamento mensal</button><button data-quick-launch>Novo lançamento</button><button data-quick-hist>Histórico</button></div><div class="filters"><label>▣ Ano: <select><option>2026</option></select></label><label>Semana: <select id="r129-week">${allW.map(x=>`<option value="${x.week}" ${x.week===last.week?'selected':''}>Semana ${x.week}</option>`).join('')}</select></label><label>Comparar com: <select id="r132-compare">${allW.map(x=>`<option value="${x.week}" ${x.week===prev.week?'selected':''}>Semana ${x.week}</option>`).join('')}</select></label></div></div>
 <div class="r127-board">
  <section class="r127-kpis"><div class="r127-title"><b>1</b> INDICADORES PRINCIPAIS • SEMANA ${last.week||'-'}</div>
   <div class="r127-kpi bad"><span>SLA Geral</span><strong>${pct(last.pct||0)}</strong><em>${sla?'Dentro da meta':'Fora da meta'}</em><small>Meta: ≤ 2,50%　 ${delta>=0?'▲ +':'▼ '}${fmt(Math.abs(delta)*100,2)} p.p.<br>${prev.week?`${(last.pct||0)>=(prev.pct||0)?'▲ +':'▼ '}${fmt(Math.abs((last.pct||0)-(prev.pct||0))*100,2)} p.p. vs semana ${prev.week}`:'Sem semana para comparar'}</small></div>
   <div class="r127-kpi ${trend>0?'bad':'good'}"><span>Tendência (Semana ${last.week||'-'})</span><strong>${trend>0?'▲':'▼'} ${fmt(Math.abs(trend),1)}%</strong><small>${trend>0?'Crescimento':'Queda'} na taxa de relave<br>vs semana ${prev.week||'-'}</small></div>
   <div class="r127-kpi"><span>Relave Total</span><strong>${fmt(last.relaveTotal)} kg</strong><small>${pct(last.pct||0)} do triado<br>Triado: ${fmt(last.totalSorted)} kg</small></div>
   <div class="r127-kpi r127-contrib"><span>Contribuição por tipo (Semana ${last.week||'-'})</span><div class="r127-stack">${types.map(x=>`<i style="width:${totalTypes?x[1]/totalTypes*100:0}%;background:${x[3]}"></i>`).join('')}</div><small>${types.map(x=>`<b style="color:${x[3]}">●</b> ${x[0]} ${pct(totalTypes?x[1]/totalTypes:0)}`).join('　')}<br>${types.map(x=>`${fmt(x[1])} kg`).join('　')}</small></div>
   <div class="r127-kpi ${mv[1]>0?'bad':'good'}"><span>Maior variação da semana</span><strong>${esc(mv[0])}</strong><small>${mv[1]>0?'▲':'▼'} ${fmt(Math.abs(mv[1]),1)}%<br>vs semana ${prev.week||'-'}</small></div>
  </section>
  <section class="r127-row two"><div class="r127-box"><h3><b>2</b> % Relave por semana × SLA (interativo)</h3>${lineChart(w,[{key:'pct',name:'% Relave',color:'#2488d8',percent:true,unit:''}],'',target)}</div><div class="r127-box"><h3><b>3</b> Kg de relave por semana (interativo)</h3>${barChart(w,'relaveTotal','')}</div></section>
  <section class="r127-row three"><div class="r127-box"><h3><b>4</b> CHT × GAO (Semana ${last.week||'-'})</h3><div class="r127-dual"><div class="r127-owner cht"><span>✣　CHT</span><strong>${fmt(last.chtKg)} kg</strong><small>${pct(last.chtPct||0)} do triado<br><i class="${variation(last.chtKg,prev.chtKg)>0?'up':'down'}">${variation(last.chtKg,prev.chtKg)>0?'▲':'▼'} ${fmt(Math.abs(variation(last.chtKg,prev.chtKg)),1)}%</i><br>vs semana ${prev.week||'-'}</small></div><div class="r127-owner gao"><span>⚙　GAO</span><strong>${fmt(last.gaoKg)} kg</strong><small>${pct(last.gaoPct||0)} do triado<br><i class="${variation(last.gaoKg,prev.gaoKg)>0?'up':'down'}">${variation(last.gaoKg,prev.gaoKg)>0?'▲':'▼'} ${fmt(Math.abs(variation(last.gaoKg,prev.gaoKg)),1)}%</i><br>vs semana ${prev.week||'-'}</small></div></div></div><div class="r127-box"><h3><b>5</b> Evolução semanal — CHT × GAO (interativo)</h3>${lineChart(w,[{key:'chtKg',name:'CHT (kg)',color:'#ef2d2d'},{key:'gaoKg',name:'GAO (kg)',color:'#10a45a'}],'')}</div><div class="r127-box"><h3><b>6</b> Relave total e participação (Semana ${last.week||'-'})</h3><div class="r122-donut"><div class="r122-donut-ring" style="background:conic-gradient(#2488d8 0 ${totalTypes?types[0][1]/totalTypes*100:0}%,#10a45a 0 ${(types[0][1]+types[1][1])/Math.max(totalTypes,1)*100}%,#ff9800 0 ${(types[0][1]+types[1][1]+types[2][1])/Math.max(totalTypes,1)*100}%,#9333ea 0 100%)"><div><b>${fmt(last.relaveTotal)} kg</b><span>${pct(last.pct||0)}</span></div></div><div class="r122-donut-legend">${types.map(x=>`<span><i style="background:${x[3]}"></i>${x[0]}　<b>${fmt(x[1])} kg (${pct(totalTypes?x[1]/totalTypes:0)})</b></span>`).join('')}</div></div></div></section>
  <section class="r127-row type"><div class="r127-box"><h3><b>7</b> Relave por tipo (interativo)</h3><div class="r127-typecards">${types.map((x,i)=>{const v=variation(x[1],n(prev[x[2]]));return `<button class="r127-type active" data-type-series="${x[2]}" style="--c:${x[3]}"><span>${icons[i]}　${x[0]}</span><strong>${fmt(x[1])} kg</strong><small>${pct(totalTypes?x[1]/totalTypes:0)} do total<br><i class="${v>0?'up':'down'}">${v>0?'▲':'▼'} ${fmt(Math.abs(v),1)}%</i><br>vs semana ${prev.week||'-'}</small></button>`}).join('')}</div></div><div class="r127-box"><h3><b>8</b> Composição por tipo e principais causas (Semana ${last.week||'-'})</h3><div class="r122-type-tabs">${types.map((x,i)=>`<button class="${i?'':'active'}" data-type-tab="${x[2]}">${x[0]}</button>`).join('')}</div><div id="r122-cause-detail">Selecione um tipo para analisar as causas.</div></div></section>
  <section class="r127-row bottom"><div class="r127-box"><h3><b>9</b> Principais causas acumuladas — 2026 (kg)</h3>${causes.map(([l,v],i)=>`<div class="r122-bar"><span>${esc(l)}</span><i style="width:${Math.max(2,v/mx*100)}%;background:${['#f5b400','#ff7a00','#ff3b30','#ef4444','#2488d8','#2563eb','#9333ea','#0f8b8d'][i]}"></i><b>${fmt(v)}</b></div>`).join('')}</div><div class="r127-box"><h3><b>10</b> Evolução por tipo — % do triado (interativo)</h3>${lineChart(w,typeSeries,'')}</div><div class="r127-box"><h3><b>11</b> Tabela semanal detalhada</h3><div style="overflow:auto"><table class="r122-table"><thead><tr><th>Semana</th><th>Triado (kg)</th><th>Relave (kg)</th><th>% Relave</th><th>Lençol</th><th>Cirúrgico</th><th>Outros</th><th>Privativos</th></tr></thead><tbody>${w.slice(-5).reverse().map(x=>`<tr><td>${x.week}</td><td>${fmt(x.totalSorted)}</td><td>${fmt(x.relaveTotal)}</td><td class="${x.pct>target?'r122-up':'r122-down'}"><b>${pct(x.pct)}</b></td><td>${fmt(x.sheetTotal)}</td><td>${fmt(x.surgicalTotal)}</td><td>${fmt(x.otherRelave)}</td><td>${fmt(x.privateRelave)}</td></tr>`).join('')}</tbody></table></div><a class="r127-more">Ver todas as semanas →</a></div></section>
 </div>`
}
function wasteInput(label,id,type='number'){return `<label>${label}<input id="waste-${id}" type="${type}" ${type==='number'?'min="0" step="0.01"':''}></label>`}
function wasteSelect(label,id,options){return `<label>${label}<select id="waste-${id}">${options.map(([v,l])=>`<option value="${v}">${l}</option>`).join('')}</select></label>`}
function wasteTabs(tab){return `<div class="waste-tabs"><button data-waste-tab="dash" class="${tab==='dash'?'active':''}">Painel de resíduos</button><button data-waste-tab="launch" class="${tab==='launch'?'active':''}">Novo lançamento</button><button data-waste-tab="hist" class="${tab==='hist'?'active':''}">Histórico de resíduos</button></div>`}
function wastePanel(){
 const rows=wasteRows(),valid=rows.filter(x=>x.billingStatus==='VALIDADO'),totalBilled=valid.reduce((a,x)=>a+n(x.billedValue),0),totalWaste=valid.reduce((a,x)=>a+n(x.wasteKg),0),totalWashed=valid.reduce((a,x)=>a+n(x.washedKg),0),tri=valid.reduce((a,x)=>a+n(x.totalSorted),0),pending=rows.filter(x=>!x.mtr.valid&&x.billingStatus!=='VALIDADO').length,envPending=rows.filter(x=>!x.mtr.valid).length;
 return `${wasteTabs('dash')}<section class="waste-card waste-audit">
  <h2>Painel de resíduos</h2>
  <p class="waste-sub">Histórico documental de resíduos</p>
  <p class="waste-sub" data-waste-audit-status role="status">Carregando o histórico de resíduos…</p>
  <div data-waste-audit-content></div>
  </section>${rows.length?`<details class="waste-card"><summary>Indicadores dos lançamentos atuais</summary><div class="waste-ey">RESÍDUOS INFECTANTES • MEDIÇÃO E FATURAMENTO</div><h3>Faturamento e destinação</h3><div class="waste-sub">Relave e lixo são controlados separadamente. O custo consolidado considera apenas cobranças validadas.</div><div class="waste-grid"><div class="waste-kpi"><span>Valor validado</span><strong>R$ ${fmt(totalBilled)}</strong></div><div class="waste-kpi"><span>Kg de lixo validado</span><strong>${fmt(totalWaste)} kg</strong></div><div class="waste-kpi"><span>Kg de roupa lavada</span><strong>${fmt(totalWashed)} kg</strong></div><div class="waste-kpi"><span>Custo lixo/kg lavado</span><strong>${totalWashed?`R$ ${fmt(totalBilled/totalWashed,4)}`:'Não apurado'}</strong></div><div class="waste-kpi"><span>% lixo/triagem</span><strong>${tri?fmt(totalWaste/tri*100)+'%':'Não apurado'}</strong></div></div><div class="waste-section"><h3>Conferência por empresa</h3><div style="overflow:auto"><table class="waste-table"><thead><tr><th>Empresa</th><th>Kg</th><th>Valor validado</th><th>Preço médio/kg</th><th>Registros</th></tr></thead><tbody>${wasteDefaultCompanies.map(company=>{const list=valid.filter(x=>x.company===company),kg=list.reduce((a,x)=>a+n(x.wasteKg),0),value=list.reduce((a,x)=>a+n(x.billedValue),0);return `<tr><td>${company}</td><td>${fmt(kg)}</td><td>R$ ${fmt(value)}</td><td>${kg?`R$ ${fmt(value/kg,4)}`:'—'}</td><td>${list.length}</td></tr>`}).join('')}</tbody></table></div></div><div class="waste-note">Lançamentos pendentes: <b>${pending}</b> • Coletas sem MTR concluído: <b>${envPending}</b>. A validação ambiental não altera o cálculo do relave.</div></details>`:''}`
}
function wasteLaunch(editId){
  const r=editId?wasteRows().find(x=>x.id===editId):null;
  const companies=[...new Set([...wasteDefaultCompanies,...(r?.company?[r.company]:[])])];
  return `${wasteTabs('launch')}<div class="waste-card">
  <h2>${r?'Editar coleta de resíduos':'Registrar coleta de resíduos'}</h2>
  <div class="waste-section">
    <h3>Manifesto de Transporte de Resíduos</h3>
    <div class="waste-form">
      <label>PDF do MTR emitido<input id="waste-mtr-document" type="file" accept=".pdf,application/pdf"></label>
      <p><a href="https://mtr.meioambiente.go.gov.br/" target="_blank" rel="noopener">Abrir MTR-GO para emitir</a></p>
    </div>
    <p id="waste-mtr-validation" class="waste-sub" role="status"></p>
    <p id="waste-mtr-status" class="waste-sub" role="status">${r?.mtrAttachment?'PDF do MTR já vinculado. Anexe outro PDF para substituir.':'Anexe o PDF para preencher os dados do manifesto.'}</p>
  </div>
  <div class="waste-form">
    ${wasteInput('Data da coleta','date','date')}
    ${wasteSelect('Empresa coletora','company',companies.map(x=>[esc(x),esc(x)]))}
    ${wasteInput('Responsável pela coleta','responsible','text')}
    ${wasteInput('Número do MTR / protocolo','environmentProtocol','text')}
    ${wasteInput('Peso declarado no MTR (kg)','manifestKg')}
    ${wasteInput('Peso medido na coleta (kg)','wasteKg')}
    ${wasteSelect('Sistema ambiental','environmentSystem',[['SEMAD','SEMAD'],['SINIR','SINIR']])}
    ${wasteSelect('Situação ambiental','environmentStatus',[['NAO_LANCADO','Não lançado'],['LANCADO','Lançado / concluído pelo MTR'],['COMPROVADO','Comprovado'],['DIVERGENTE','Com divergência']])}
    ${wasteInput('Data de emissão do MTR','environmentDate','date')}
    ${wasteInput('Responsável pela emissão','environmentResponsible','text')}
  </div>
  <details class="waste-section" id="waste-more"><summary>Pesagens, faturamento e comprovante da coletora</summary>
    <div class="waste-form">
      ${wasteInput('Kg de triagem','totalSorted')}${wasteInput('Kg no Forms','formsKg')}
      ${wasteInput('Kg no comprovante da coletora','documentKg')}${wasteInput('Kg de roupa lavada','washedKg')}
      ${wasteInput('Preço contratado por kg','contractedPrice')}${wasteInput('Valor cobrado','billedValue')}
      ${wasteInput('Número da nota fiscal','invoice','text')}
      ${wasteSelect('Situação do faturamento','billingStatus',[['PENDENTE','Aguardando nota fiscal'],['VALIDADO','Cobrança validada'],['DIVERGENTE','Divergente'],['RECUSADO','Recusado']])}
      <label>Comprovante da coletora (PDF, imagem ou XLSX)<input id="waste-document" type="file" accept=".pdf,.jpg,.jpeg,.png,.xlsx"></label>
    </div>
    <div class="waste-auto">
      <div><span>Valor estimado da coleta</span><b id="waste-calculated">Não apurado</b></div>
      <div><span>Diferença da cobrança</span><b id="waste-difference">Não apurada</b></div>
      <div><span>Custo por kg lavado</span><b id="waste-cost">Não apurado</b></div>
      <div><span>% lixo/triagem</span><b id="waste-percent">Não apurado</b></div>
    </div>
  </details>
  <div class="waste-form"><label>Observações<textarea id="waste-notes"></textarea></label></div>
  <p id="waste-rate-note" class="waste-sub"></p>
  <p id="waste-save-status" aria-live="polite"></p>
  <div class="waste-actions"><button class="waste-btn" data-waste-cancel>${r?'Cancelar':'Voltar'}</button>
  <button class="waste-btn waste-primary" id="waste-save">${r?'Salvar alterações':'Salvar lançamento'}</button></div></div>`;
}
function wasteHistory(){
const rows=wasteRows().slice().reverse();
const collectedCompanies=[...new Set([...wasteDefaultCompanies,...rows.map(row=>String(row.company||'').trim().toUpperCase().replace(/^INDICOM$/,'INDCOM')).filter(Boolean)])];
return `${wasteTabs('hist')}<div class="waste-card"><div class="waste-ey">HISTÓRICO E AUDITORIA</div><h2>Coletas de resíduos</h2>
<form class="waste-form" data-waste-history-filters>
  <label>Mês<input type="month" name="month"></label>
  <label>Coletora<select name="company"><option value="">Todas</option>${collectedCompanies.map(company=>`<option value="${esc(company)}">${esc(company)}</option>`).join('')}</select></label>
  <label>Buscar protocolo ou data<input type="search" name="search"></label>
</form>
<p class="waste-sub" data-waste-history-total role="status"></p>
<section class="waste-section">
  <h3>Conferir pesos da Indicom em lote</h3>
  <label>Selecionar pré-nota (PDF)<input type="file" accept=".pdf,application/pdf" data-waste-pre-note></label>
  <p class="waste-sub" data-waste-pre-note-message role="status">Compare data e peso com as coletas já lançadas.</p>
  <div data-waste-pre-note-results></div>
</section>
<div style="overflow:auto"><table class="waste-table"><thead><tr><th>Data</th><th>Empresa</th><th>Kg lixo</th><th>Kg triagem</th><th>Kg Forms</th><th>Kg MTR</th><th>Kg comprovante</th><th>Preço/kg</th><th>Estimado</th><th>Cobrado</th><th>Diferença</th><th>Faturamento</th><th>Ambiental</th><th>Protocolo</th><th>Ações</th></tr></thead><tbody>${rows.map(r=>`<tr data-waste-history-id="${esc(r.id)}"><td>${String(r.date||'').split('-').reverse().join('/')}</td><td>${esc(r.company)}</td><td>${fmt(r.wasteKg)}</td><td>${fmt(r.totalSorted)}</td>${['formsKg','manifestKg','documentKg'].map(key=>`<td>${r[key]==null||r[key]===''?'—':fmt(n(r[key]))}</td>`).join('')}<td>${r.mtr.rate==null?'—':'R$ '+fmt(r.mtr.rate,4)}</td><td>${r.calculatedValue==null?'—':'R$ '+fmt(r.calculatedValue)}</td><td>${r.billedRecorded?'R$ '+fmt(r.billedValue):'—'}</td><td class="${r.billingInputsReady?(Math.abs(r.difference)>0.01?'waste-bad':'waste-ok'):''}">${r.billingInputsReady?'R$ '+fmt(r.difference):'—'}</td><td><span class="waste-status ${r.billingStatus==='VALIDADO'?'waste-ok':['DIVERGENTE','RECUSADO'].includes(r.billingStatus)?'waste-bad':''}">${esc((!r.billingStatus||r.billingStatus==='PENDENTE')&&r.mtr.valid?(r.invoice?'NF em conferência':'NF não lançada'):r.billingStatus||'PENDENTE')}</span></td><td><span class="waste-status ${r.mtr.valid?'waste-ok':r.environmentStatus==='DIVERGENTE'?'waste-bad':''}">${esc(r.mtr.valid?'MTR concluído':r.environmentStatus||'NÃO LANÇADO')}</span></td><td>${esc(r.environmentProtocol||'—')} <small class="waste-status waste-ok" data-waste-weight-review></small></td><td>${r.mtrAttachment?.path?`<button class="waste-btn" data-waste-mtr="${esc(r.id)}">PDF do MTR</button>`:''}${r.attachment?.path?`<button class="waste-btn" data-waste-doc="${esc(r.id)}">Comprovante</button>`:''}<button class="waste-btn" data-waste-edit="${esc(r.id)}">Editar</button><button class="waste-btn" data-waste-del="${esc(r.id)}">Excluir</button></td></tr>`).join('')||'<tr><td colspan="15">Nenhuma coleta de lixo lançada.</td></tr>'}</tbody></table></div></div>`}
function bindWasteLaunch(root,editId){
  const original=editId?wasteRows().find(row=>row.id===editId):null;
  const ids=['date','company','responsible','invoice','wasteKg','totalSorted','formsKg','manifestKg','documentKg','washedKg',
    'contractedPrice','billedValue','billingStatus','environmentSystem','environmentStatus','environmentDate','environmentProtocol','environmentResponsible','notes'];
  const el=id=>root.querySelector('#waste-'+id);
  const fields=()=>Object.fromEntries(ids.map(id=>[id,el(id)?.value||'']));
  if(original){
    ids.forEach(id=>{el(id).value=original[id]??'';});
    el('environmentStatus').value=window.GAO_WASTE_MTR_VALUE.environmentalStatus(original)||'NAO_LANCADO';
  }
  else el('date').value=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  el('manifestKg').step='any';
  const recalc=()=>{
    const x=fields(),c=wasteCalc(x);
    const calculated=c.calculatedValue!==null;
    el('mtr-validation').textContent=c.mtr.valid?'MTR concluído. O peso e o valor estimado entram no painel ao salvar.':'O MTR fica concluído ao informar protocolo e peso com situação Lançado ou Comprovado.';
    el('rate-note').textContent=c.mtr.rate!==null&&!n(x.contractedPrice)
      ?'Tarifa de referência usada: R$ '+fmt(c.mtr.rate)+' por kg. Informe a tarifa da coleta se for diferente.' : '';
    el('calculated').textContent=calculated?'R$ '+fmt(c.calculatedValue):'Não apurado';
    el('difference').textContent=c.billingInputsReady?'R$ '+fmt(c.difference):'Não apurada';
    el('cost').textContent=x.billedValue===''||c.costPerWashedKg==null?'Não apurado':'R$ '+fmt(c.costPerWashedKg,4);
    el('percent').textContent=!n(x.wasteKg)||c.percentTriaged==null?'Não apurado':fmt(c.percentTriaged*100,2)+'%';
  };
  ['wasteKg','manifestKg','totalSorted','washedKg','contractedPrice','billedValue','date','company','environmentStatus','environmentProtocol','billingStatus','invoice'].forEach(id=>el(id).addEventListener('input',recalc));
  recalc();
  const button=el('save'),status=el('save-status'),mtr=el('mtr-document');
  const edited=new Set(),imported=new Map();
  let reading=false,request=0,saving=false;
  ids.forEach(id=>el(id).addEventListener('input',()=>{edited.add(id);imported.delete(id);}));
  mtr.onchange=async()=>{
    const revision=++request,file=mtr.files[0],message=el('mtr-status');
    for(const [id,value] of imported) if(el(id).value===value) el(id).value=original?.[id]??(id==='environmentStatus'?'NAO_LANCADO':id==='environmentSystem'?'SEMAD':id==='company'?wasteDefaultCompanies[0]:'');
    imported.clear();
    reading=!!file;button.disabled=reading||saving;
    if(!file){message.textContent='Anexe o PDF para preencher os dados do manifesto.';return;}
    message.textContent='Lendo o PDF do MTR…';
    try{
      const {readMtr}=await import('/waste-mtr-import-v1.mjs');
      const result=await readMtr(file);
      if(revision!==request||!mtr.isConnected) return;
      if(!result) throw Error('Não foi possível reconhecer o texto do MTR. Preencha os dados manualmente e mantenha o PDF anexado.');
      const suggestions={environmentProtocol:result.protocol,company:result.company,manifestKg:result.weight,
        environmentSystem:result.system,environmentStatus:'LANCADO',environmentDate:result.issueDate,
        environmentResponsible:result.responsible,date:result.transportDate};
      const conflicts=[];
      for(const [id,value] of Object.entries(suggestions)){
        if(value===null||value===undefined) continue;
        const existing=el(id).value;
        if(edited.has(id)||(original?.[id]&&existing!==String(value))){if(existing!==String(value)) conflicts.push(id);continue;}
        el(id).value=String(value);
        imported.set(id,el(id).value);
      }
      if(!result.transportDate&&!original&&!edited.has('date')) el('date').value='';
      message.textContent='MTR '+result.protocol+' identificado. '+(result.weight===null?'Confira o peso declarado. ':'Peso declarado: '+fmt(result.weight)+' kg. ')+
        (!result.transportDate?'Confirme a data da coleta. ':'')+(conflicts.length?'Campos já preenchidos foram mantidos. Confira se correspondem ao PDF.':'Revise os dados antes de salvar.');
      recalc();
    }catch(error){if(revision===request)message.textContent=error.message?.startsWith('Não foi possível reconhecer')?error.message:'Não foi possível ler o PDF. Preencha os campos manualmente e mantenha o documento anexado.';}
    finally{if(revision===request){reading=false;button.disabled=saving;}}
  };
  root.querySelector('[data-waste-cancel]').onclick=()=>render('waste-dash');
  const uploads=new Map();
  button.onclick=async()=>{
    if(reading||saving) return;
    const x=fields();
    status.textContent='';
    x.environmentStatus=window.GAO_WASTE_MTR_VALUE.environmentalStatus(x);
    if(!x.date||!x.company||(!n(x.wasteKg)&&!n(x.manifestKg)&&!(x.manifestKg!==''&&window.GAO_WASTE_MTR_VALUE.estimate(x).valid))){
      status.textContent='Informe a data da coleta, a empresa e pelo menos um peso da coleta ou do MTR.';return;
    }
    if(x.billingStatus==='VALIDADO'&&(!n(x.wasteKg)||!window.GAO_WASTE_MTR_VALUE.estimate(x).rate||!n(x.washedKg)||x.billedValue==='')){
      el('more').open=true;
      status.textContent='Para validar o faturamento, informe peso medido, preço, peso de roupa lavada e valor cobrado.';return;
    }
    const invalid=ids.map(el).find(input=>!input.checkValidity());
    if(invalid){invalid.closest('details')?.setAttribute('open','');invalid.reportValidity();return;}
    const previousId=original?.id||button.dataset.entryId;
    if(x.environmentProtocol&&wasteRows().some(row=>row.id!==previousId&&row.environmentSystem===x.environmentSystem&&String(row.environmentProtocol||'').trim()===x.environmentProtocol.trim())){
      status.textContent='Este MTR já está vinculado a um lançamento. Abra o histórico para editar o registro existente.';return;
    }
    saving=true;button.disabled=true;
    try{
      x.id=previousId||(button.dataset.entryId=crypto.randomUUID());
      x.savedAt=original?.savedAt||new Date().toISOString();
      const previous=wasteState().entries.find(row=>row.id===x.id);
      for(const [field,input] of [['mtrAttachment',mtr],['attachment',el('document')]]){
        const file=input.files[0];
        if(file&&uploads.get(field)?.file!==file){
          status.textContent=field==='mtrAttachment'?'Enviando MTR…':'Enviando comprovante…';
          uploads.set(field,{file,value:await window.GAO_WASTE_DOCUMENTS.upload(file,x.id)});
        }
        x[field]=(file&&uploads.get(field)?.value)||previous?.[field]||null;
      }
      if(previous) updateWaste(x.id,x);else saveWaste(x);
      if(await confirmRemoteSave(original?'Alteração da coleta':'Lançamento da coleta',WASTE_STORE)) render('waste-hist');
      else status.textContent='Aguardando confirmação do banco. Clique em salvar para tentar novamente.';
    }catch(error){status.textContent=error.message;}
    finally{saving=false;button.disabled=reading;}
  };
}
function bindWasteHistory(root){
const filters=root.querySelector('[data-waste-history-filters]');
void import('/waste-collection-review-v1.mjs?v=1').then(({mountCollectionReview,recordWeightReviews})=>{
  if(!filters?.isConnected)return;
  mountCollectionReview(root,{
    getRows:wasteRows,
    saveReviews:(lines,ids,file)=>window.GAO_CHEM_REVIEW_WASTE((state,actor,when)=>recordWeightReviews(state,lines,ids,file,actor,when))
  });
}).catch(()=>{
  if(filters?.isConnected)root.querySelector('[data-waste-pre-note-message]').textContent='A conferência não carregou. Atualize a página para tentar novamente.';
});

root.querySelectorAll('[data-waste-doc],[data-waste-mtr]').forEach(button=>button.onclick=async()=>{
  const isMtr=!!button.dataset.wasteMtr;
  const row=wasteRows().find(row=>row.id===(isMtr?button.dataset.wasteMtr:button.dataset.wasteDoc));
  const attachment=isMtr?row?.mtrAttachment:row?.attachment;
  if(!attachment)return;
  try{await window.GAO_WASTE_DOCUMENTS.download(attachment.path,attachment.name);}catch(error){alert(error.message);}
});root.querySelectorAll('[data-waste-del]').forEach(b=>b.onclick=async()=>{if(confirm('Excluir este lançamento de lixo?')){deleteWaste(b.dataset.wasteDel);await confirmRemoteSave('Exclusão do lixo',WASTE_STORE);render('waste-hist')}});root.querySelectorAll('[data-waste-edit]').forEach(b=>b.onclick=()=>render('waste-launch',b.dataset.wasteEdit))}
function bindWasteTabs(root){root.querySelectorAll('[data-waste-tab]').forEach(b=>b.onclick=()=>render('waste-'+b.dataset.wasteTab))}
function input(label,id,type='number'){return `<label>${label}<input id="r122-${id}" type="${type}" ${type==='number'?'min="0" step="0.01"':''}></label>`}
function launch(){return `<div class="r122-card"><div class="r122-ey">LANÇAMENTO DIÁRIO</div><h2>Registrar Relave</h2><div class="r122-sub">Lance apenas os pesos das causas. Relave CHT, Relave GAO, Relave Total e percentuais são calculados automaticamente.</div><div class="r122-form">${input('Data','date','date')}${input('Responsável','responsible','text')}${input('Comanda','command','text')}${input('Total triado (kg)','totalSorted')}</div><div class="r122-groups"><div class="r122-group"><h3>Cirúrgico</h3><div class="r122-causes">${fields.surgical.map(([k,l])=>input(l,k)).join('')}</div></div><div class="r122-group"><h3>Lençol</h3><div class="r122-causes">${fields.sheet.map(([k,l])=>input(l,k)).join('')}</div></div></div><div class="r122-form" style="margin-top:14px">${input('Relave Outros','otherRelave')}${input('Relave Privativos','privateRelave')}</div><div class="r122-auto"><div>Relave CHT<b id="r122-cht">0,00 kg</b></div><div>Relave GAO<b id="r122-gao">0,00 kg</b></div><div>Relave total<b id="r122-total">0,00 kg</b></div><div>% total de relave<b id="r122-pct">0,00%</b></div></div><div class="r122-note"><b>CHT:</b> Cirúrgico Óleo + Sangue + Resíduo + Lençol Amarelo + Sangue + Resíduo. <b>GAO:</b> Rasgado + Limpo + Cola/Fita + Permanente + Passadoria + Tinta + Nó, conforme a lógica da planilha oficial.</div><div class="r122-actions"><button class="r122-btn r122-primary" id="r122-save">Salvar lançamento</button></div></div>`}
function history(){const rows=all().slice().reverse();return `<div class="r122-card"><div class="r122-ey">HISTÓRICO</div><h2>Relave do Dia</h2><div style="overflow:auto"><table class="r122-table"><thead><tr><th>Data</th><th>Semana</th><th>Responsável</th><th>Comanda</th><th>Total triado</th><th>Relave total</th><th>% Relave</th><th>CHT</th><th>GAO</th><th>Lençol</th><th>Cirúrgico</th><th>Ações</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${String(r.date).split('-').reverse().join('/')}</td><td>${r.week||weekNo(r.date)}</td><td>${esc(r.responsible)}</td><td>${esc(r.command)}</td><td>${fmt(r.totalSorted)} kg</td><td><b>${fmt(r.relaveTotal)} kg</b></td><td>${pct(r.pctTotal)}</td><td>${fmt(r.chtKg)} kg</td><td>${fmt(r.gaoKg)} kg</td><td>${fmt(r.sheetTotal)} kg</td><td>${fmt(r.surgicalTotal)} kg</td><td>${relaveCanEdit?(Array.isArray(r.relaveItems)?'':`<button class="r128-edit" data-edit="${esc(r.__key)}">Editar</button>`)+`<button class="r128-del" data-del="${esc(r.__key)}">Excluir</button>`:'—'}</td></tr>`).join('')}</tbody></table></div></div>`}
function bindHistory(root){if(!relaveCanEdit)return;root.querySelectorAll('[data-del]').forEach(b=>b.onclick=async()=>{if(confirm('Excluir este lançamento do histórico?')){deleteEntry(b.dataset.del);await confirmRemoteSave('Exclusão');render('hist')}});root.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>{const r=all().find(x=>x.__key===b.dataset.edit);if(r)render('launch',r.__key)})}
function bindLaunch(root,editKey){const original=editKey?all().find(x=>x.__key===editKey):null;const causeIds=[...fields.surgical,...fields.sheet].map(x=>x[0]).concat(['otherRelave','privateRelave']);const ids=causeIds.concat(['totalSorted']);const recalc=()=>{const x={};ids.forEach(k=>x[k]=n(root.querySelector('#r122-'+k)?.value));const c=calc(x);root.querySelector('#r122-cht').textContent=fmt(c.chtKg)+' kg';root.querySelector('#r122-gao').textContent=fmt(c.gaoKg)+' kg';root.querySelector('#r122-total').textContent=fmt(c.relaveTotal)+' kg';root.querySelector('#r122-pct').textContent=pct(c.pctTotal)};ids.forEach(k=>root.querySelector('#r122-'+k)?.addEventListener('input',recalc));const d=root.querySelector('#r122-date');if(original){root.querySelector('h2').textContent='Editar Relave';root.querySelector('#r122-save').textContent='Salvar alterações';['date','responsible','command',...ids].forEach(k=>{const el=root.querySelector('#r122-'+k);if(el)el.value=original[k]==null?'':String(original[k])});recalc();const cancel=document.createElement('button');cancel.className='r122-btn';cancel.textContent='Cancelar';cancel.onclick=()=>render('hist');root.querySelector('.r122-actions').prepend(cancel)}else if(d&&!d.value)d.value=new Date().toISOString().slice(0,10);root.querySelector('#r122-save').onclick=async()=>{const x={};['date','responsible','command',...ids].forEach(k=>x[k]=root.querySelector('#r122-'+k)?.value||'');if(!x.date||!n(x.totalSorted)){alert('Informe a data e o total triado.');return}x.week=weekNo(x.date);x.savedAt=new Date().toISOString();x.id=original?.id||crypto.randomUUID?.()||Date.now().toString(36);const checked=calc({...x,__historical:false});if(checked.relaveTotal>checked.totalSorted){alert('Confira o lançamento: o relave total ('+fmt(checked.relaveTotal)+' kg) ficou maior que o total triado ('+fmt(checked.totalSorted)+' kg). Corrija o total triado ou os pesos de relave antes de salvar.');return}if(original){requireRelaveManager();const changedCauses=causeIds.some(k=>n(x[k])!==n(original[k]));const updated={...original,...x};if(changedCauses){const computed=calc({...updated,__historical:false});['chtKg','gaoKg','relaveTotal','sheetTotal','surgicalTotal'].forEach(k=>updated[k]=computed[k])}updateEntry(editKey,updated);await confirmRemoteSave('Alteração');render('hist')}else{saveEntry(checked);await confirmRemoteSave('Lançamento de relave');render('dash')}};}
function bindDashboard(root){

 root.querySelector("[data-quick-launch]")?.addEventListener("click",()=>render("launch"));
 root.querySelector("[data-quick-hist]")?.addEventListener("click",()=>render("hist"));
 root.querySelector("#r129-week")?.addEventListener("change",e=>{dashboardWeek=Number(e.target.value);comparisonWeek=null;render("dash")});
 root.querySelector("#r132-compare")?.addEventListener("change",e=>{comparisonWeek=Number(e.target.value);render("dash")});
 root.querySelector("#r132-month")?.addEventListener("change",e=>{dashboardMonth=e.target.value;render("dash")});
 root.querySelector("[data-mode-month]")?.addEventListener("click",()=>{dashboardMode="monthly";render("dash")});
 root.querySelector("[data-mode-week]")?.addEventListener("click",()=>{dashboardMode="weekly";render("dash")});
 if(dashboardMode==="monthly")return;
 root.querySelectorAll('[data-type-series]').forEach(btn=>btn.addEventListener('click',()=>{btn.classList.toggle('active'); const key=({sheetTotal:'sheetPct',surgicalTotal:'surgicalPct',otherRelave:'otherPct',privateRelave:'privatePct'})[btn.dataset.typeSeries]; const chart=[...root.querySelectorAll('.r122-chart')].find(c=>c.querySelector('[data-series="'+key+'"]')); if(chart){const g=chart.querySelector('[data-series="'+key+'"]'); if(g)g.style.display=btn.classList.contains('active')?'':'none'; const leg=chart.querySelector('[data-toggle-series="'+key+'"]'); if(leg)leg.classList.toggle('active',btn.classList.contains('active'));}}));
 // Interações por gráfico: cada legenda controla somente o gráfico onde está.
 root.querySelectorAll('.r122-chart').forEach(chart=>{
   chart.querySelectorAll('[data-toggle-series]').forEach(btn=>btn.addEventListener('click',e=>{
     e.preventDefault(); e.stopPropagation();
     btn.classList.toggle('active'); const key=btn.dataset.toggleSeries;
     chart.querySelectorAll(`.r122-series[data-series="${key}"]`).forEach(g=>g.style.display=btn.classList.contains('active')?'':'none');
     const all=chart.querySelector('[data-toggle-all]'); if(all){const bs=[...chart.querySelectorAll('[data-toggle-series]')];all.classList.toggle('active',bs.every(x=>x.classList.contains('active')))}
   }));
   chart.querySelectorAll('[data-toggle-all]').forEach(btn=>btn.addEventListener('click',e=>{
     e.preventDefault(); e.stopPropagation(); const bs=[...chart.querySelectorAll('[data-toggle-series]')]; const on=!bs.every(x=>x.classList.contains('active'));
     bs.forEach(b=>{b.classList.toggle('active',on);const key=b.dataset.toggleSeries;chart.querySelectorAll(`.r122-series[data-series="${key}"]`).forEach(g=>g.style.display=on?'':'none')});btn.classList.toggle('active',on);
   }));
 });
 // Tooltip real no hover, inclusive percentual da semana.
 let tip=document.getElementById('r122-tooltip'); if(!tip){tip=document.createElement('div');tip.id='r122-tooltip';tip.className='r122-tooltip';document.body.appendChild(tip)}
 root.querySelectorAll('.r122-point').forEach(pt=>{pt.addEventListener('mouseenter',()=>{tip.textContent=pt.dataset.tip||'';tip.style.display='block'});pt.addEventListener('mousemove',e=>{tip.style.left=(e.clientX+14)+'px';tip.style.top=(e.clientY+14)+'px'});pt.addEventListener('mouseleave',()=>tip.style.display='none')});
 const rows=all().filter(r=>n(r.totalSorted)>0),w=weekly(rows),last=w.at(-1)||{};
 const map={sheetTotal:fields.sheet,surgicalTotal:fields.surgical,otherRelave:[],privateRelave:[]};
 function detail(key){const box=root.querySelector('#r122-cause-detail');if(!box)return;const list=map[key]||[];if(!list.length){box.innerHTML='<div class="r122-note">Este tipo é lançado como total consolidado, sem causas detalhadas.</div>';return}const vals=list.map(([k,l])=>[l,rows.filter(r=>(r.week||weekNo(r.date))===Number(dashboardWeek||last.week)).reduce((a,r)=>a+n(r[k]),0)]).sort((a,b)=>b[1]-a[1]),tot=vals.reduce((a,x)=>a+x[1],0)||1;box.innerHTML=vals.map(([l,v])=>`<div class="r122-cause-row"><span>${esc(l)}</span><b>${fmt(v)} kg</b><em>${pct(v/tot)}</em></div>`).join('')}
 root.querySelectorAll('[data-type-tab]').forEach(b=>b.onclick=()=>{root.querySelectorAll('[data-type-tab]').forEach(x=>x.classList.remove('active'));b.classList.add('active');detail(b.dataset.typeTab)});detail('sheetTotal');
}
function fitRelave(){const root=document.getElementById('rel122');if(!root)return;root.style.width='100%';root.style.maxWidth='1240px';root.style.marginLeft='auto';root.style.marginRight='auto';root.style.zoom='1';root.style.transform='none';}
let disposeRelaveOperation, relaveCanEdit=false;
const requireRelaveManager=()=>{if(!relaveCanEdit)throw Error('Entre com uma conta de gestor para editar lançamentos do Relave.');};
async function loadRelaveEditAccess(){
 const ready=await window.GAO_AUTH_READY;
 const token=(window.GAO_AUTH_SESSION||ready)?.access_token;
 if(!token)return false;
 const headers={apikey:'sb_publishable_icrk6TaZexgiSIq63zX_ng_40JGaYlJ',Authorization:'Bearer '+token};
 const response=await fetch('https://fquzuxdqvhecijjuxbmg.supabase.co/rest/v1/rpc/relave_can_edit',{headers,cache:'no-store'});
 return response.ok&&(await response.json())===true;
}
function operationRecord(row){
 const historicalItems=[...fields.sheet.map(([key,reason])=>({type:'Lençol',reason,weight:n(row[key])})),...fields.surgical.map(([key,reason])=>({type:'Cirúrgico',reason,weight:n(row[key])})),{type:'Outros',reason:'Outros',weight:n(row.otherRelave)}].filter(item=>item.weight>0);
 const legacyWeight=historicalItems.reduce((sum,item)=>sum+item.weight,0);
 const difference=Math.round((row.relaveTotal-legacyWeight)*100)/100;
 if(difference>0)historicalItems.push({type:'Outros',reason:'Saldo do histórico',weight:difference});
 return {key:row.__key,command:String(row.command??''),date:row.date,kind:row.kind||'internal',client:row.client||'',clientId:row.clientId||null,issue:row.issue||'',action:row.action||'',responsible:row.responsible||'',sorted:n(row.totalSorted),trashKg:row.trashKg??null,items:row.relaveItems||(difference<0?[{type:'Outros',reason:'Total registrado no histórico',weight:row.relaveTotal}]:historicalItems),canWeigh:Array.isArray(row.relaveItems),weighing:row.weighing,expeditionCommand:row.expeditionCommand,receivingCommand:row.receivingCommand,qualityVolume:row.qualityVolume,qualityWeight:row.qualityWeight,returnedWeight:row.returnedWeight};
}
async function syncRelaveOperation(){
 try{if(!window.GAO_CHEM_DB_SYNC)throw Error();await window.GAO_CHEM_DB_SYNC(STORE)}
 catch{throw Error('Dados gravados neste dispositivo. A sincronização está pendente. Tente salvar novamente.')}
}
async function saveOperationRecord(record,key){
 if(key)requireRelaveManager();
 const previous=all().find(row=>row.__key!==key&&(row.kind||'internal')===record.kind&&row.date===record.date&&String(row.command).toLowerCase()===record.command.toLowerCase());
 if(previous){
  if(JSON.stringify(previous.relaveItems)!==JSON.stringify(record.items)||n(previous.totalSorted)!==record.sorted||(previous.trashKg??null)!==(record.trashKg??null)||previous.client!==record.client||(previous.clientId||null)!==record.clientId||(previous.issue||'')!==record.issue||(previous.action||'')!==record.action||previous.responsible!==record.responsible||(record.kind==='customer'&&['expeditionCommand','receivingCommand','qualityVolume','qualityWeight','returnedWeight'].some(field=>(previous[field]??null)!==(record[field]??null))))throw Error('Já existe um lançamento desse tipo para esta comanda e data.');
  await syncRelaveOperation();
  return operationRecord(previous);
 }
 const current=key&&all().find(row=>row.__key===key);
 if(key&&!current)throw Error('Lançamento indisponível para edição.');
 const id=current?.id||crypto.randomUUID();
 const {items,sorted,...details}=record;
 const weightOf=type=>items.filter(item=>item.type===type).reduce((sum,item)=>sum+item.weight,0);
 const payload={...details,id,totalSorted:sorted,relaveItems:items,privateRelave:weightOf('Privativo'),sheetTotal:weightOf('Lençol'),surgicalTotal:weightOf('Cirúrgico'),otherRelave:weightOf('Outros')};
 if(current){
  const weighing=current.weighing;
  if(weighing&&record.kind!==(current.kind||'internal'))throw Error('O tipo precisa permanecer o mesmo enquanto houver pesagem vinculada.');
  const weightChanged=Math.round(n(current.relaveTotal)*100)!==Math.round(items.reduce((sum,i)=>sum+i.weight,0)*100);
  const numberChanged=weighing&&record.kind==='customer'&&record.expeditionCommand!==(weighing.expeditionCommand||current.expeditionCommand||'');
  if(numberChanged&&!record.expeditionCommand?.trim())throw Error('Informe a comanda da expedição.');
  const updatedWeighing=weighing&&(weightChanged||numberChanged)
   ?{...weighing,...(numberChanged?{expeditionCommand:record.expeditionCommand}:{}),resolved:false}:weighing;
  updateEntry(key,{...current,...payload,week:weekNo(record.date),weighing:updatedWeighing});
 }else saveEntry(payload);
 await syncRelaveOperation();
 return operationRecord(all().find(row=>row.id===id));
}
async function saveOperationWeighing(record,weighing,expeditionDate){
 const rows=all();
 const row=rows.find(entry=>entry.__key===record.key);
 if(!row||!Array.isArray(row.relaveItems))throw Error('Comanda indisponível para conferência.');
 if(row.kind==='customer'&&!weighing.expeditionCommand?.trim())throw Error('Informe a comanda da expedição.');
 const changedDate=expeditionDate!==undefined&&expeditionDate!==row.date;
 if(row.kind==='customer'||row.weighing||changedDate)requireRelaveManager();
 const correction={};
 if(changedDate){
  const date=new Date(expeditionDate+'T12:00:00Z');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(expeditionDate)||!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==expeditionDate)
   throw Error('Informe uma data de expedição válida.');
  const command=String(row.command).toLowerCase();
  if(rows.some(other=>other.__key!==row.__key&&(other.kind||'internal')===(row.kind||'internal')&&other.date===expeditionDate&&String(other.command).toLowerCase()===command))
   throw Error('Já existe um lançamento para esta comanda na data informada.');
  Object.assign(correction,{date:expeditionDate,week:weekNo(expeditionDate)});
 }
 updateEntry(row.__key,{...state().overrides[row.__key],...correction,weighing});
 await syncRelaveOperation();
 return operationRecord({...row,...correction,weighing});
}
async function excludeOperationRecord(record){
 requireRelaveManager();
 if(record.archived){
  if(!window.GAO_RELAVE_ARCHIVE_EXCLUDE)throw Error('Exclusão do histórico indisponível.');
  await window.GAO_RELAVE_ARCHIVE_EXCLUDE(record.command,record.date);
  return;
 }
 deleteEntry(record.key);
 await syncRelaveOperation();
}
async function loadRelaveClients(){
 const ready=await window.GAO_AUTH_READY;
 const token=(window.GAO_AUTH_SESSION||ready)?.access_token;
 if(!token)throw Error('Entre no portal para consultar os clientes.');
 const headers={apikey:'sb_publishable_icrk6TaZexgiSIq63zX_ng_40JGaYlJ',Authorization:'Bearer '+token};
 const clients=[],limit=250;
 for(let offset=0;;offset+=limit){
  const query=new URLSearchParams({order:'name,id',limit:String(limit),offset:String(offset)});
  const response=await fetch('https://fquzuxdqvhecijjuxbmg.supabase.co/rest/v1/rpc/relave_launch_clients?'+query,{headers,cache:'no-store'});
  if(!response.ok)throw Error('Cadastro de clientes indisponível.');
  const rows=await response.json();
  clients.push(...rows);
  if(rows.length<limit)return clients;
 }
}
async function loadRelaveOperation(root){
 const host=document.createElement('div');
 root.replaceChildren(host);
 host.textContent='Carregando painel de relave…';
 try{
  const [{mountRelave},{mergeRelaveArchive}]=await Promise.all([
   import('/relave-operation-v1.mjs?v=31'),import('/relave-archive-v1.mjs?v=3')
  ]);
  let archive,archiveError=false;
  try{await window.GAO_CHEM_DB_LOAD?.();archive=await window.GAO_RELAVE_ARCHIVE?.()}
  catch(error){archiveError=true;console.error('[GAO Relave histórico]',error)}
  const canEdit=await loadRelaveEditAccess().catch(()=>false);
  if(!host.isConnected)return;
  relaveCanEdit=canEdit;
  const records=all().filter(row=>/^\d{4}-\d{2}-\d{2}$/.test(row.date)).map(operationRecord);
  disposeRelaveOperation=mountRelave(host,{records:mergeRelaveArchive(records,archive?.rows||[],archive?.excludedRows),archiveError,canEdit,excludeRecord:excludeOperationRecord,saveRecord:saveOperationRecord,saveWeighing:saveOperationWeighing,loadClients:loadRelaveClients,openHistory:()=>render('hist')});
 }catch(error){
  if(!host.isConnected)return;
  console.error('[GAO Relave]',error);
  host.textContent='O novo painel de relave não pôde ser carregado.';
  const button=document.createElement('button');
  button.textContent='Abrir histórico';
  button.onclick=()=>render('hist');
  host.append(button);
 }
}
function render(tab='dash',editKey){const root=document.getElementById('rel122');if(!root)return;disposeRelaveOperation?.();disposeRelaveOperation=null;if(tab==='dash'){void loadRelaveOperation(root);fitRelave();return}const isWaste=tab.startsWith('waste-'),wasteTab=isWaste?tab.slice(6):'';const tabs=tab==='dash'||isWaste?'':`<div class="r122-tabs"><button data-t="dash">Painel relave</button><button data-t="hist" class="${tab==='hist'?'active':''}">Histórico relave</button></div>`;root.innerHTML=isWaste?(wasteTab==='dash'?wastePanel():wasteTab==='launch'?wasteLaunch(editKey):wasteHistory()):tabs+(tab==='dash'?dashboard():tab==='launch'?launch():history());root.querySelectorAll('[data-t]').forEach(b=>b.onclick=()=>render(b.dataset.t));if(tab==='launch')bindLaunch(root,editKey);if(tab==='dash')bindDashboard(root);if(tab==='hist')bindHistory(root);if(isWaste){try{window.history.replaceState(window.history.state,'','/quimicos'+location.search+(wasteTab==='launch'?'#residuos-novo':wasteTab==='hist'?'#residuos-historico':'#residuos'))}catch{}window.dispatchEvent(new CustomEvent('gao-waste-view',{detail:{tab:wasteTab}}));bindWasteTabs(root);window.GAO_WASTE_DOCUMENTS?.bind(root);if(wasteTab==='launch')bindWasteLaunch(root,editKey);if(wasteTab==='hist')bindWasteHistory(root)}fitRelave()}
function mount(force=false){
 ensureTab();
 if(!force&&!isRelaveRoute()){restoreChemicalContent();return}
 const main=getMountPoint();
 if(!main){restoreChemicalContent();return}
 css();wasteCss();
 let host=document.getElementById('rel122');
 if(!host){host=document.createElement('section');host.id='rel122';host.style.cssText='margin:18px 0 40px;width:100%'}
 if(host.parentElement!==main)main.appendChild(host);
 isolateRelave(main,host);
 render(isWasteRoute()?(location.hash==='#residuos-novo'?'waste-launch':location.hash==='#residuos-historico'?'waste-hist':'waste-dash'):'dash');mounted=true;
}
window.addEventListener('gao-open-waste',event=>openWaste(['dash','launch','hist'].includes(event.detail?.tab)?event.detail.tab:'dash'));
const historicalReady=fetch(DATA).then(r=>r.ok?r.json():{rows:[]}).then(d=>{historical=(d.rows||[]).map(x=>({...x,__historical:true}));mount()}).catch(()=>mount());
window.GAO_RELAVE_RECORDS=async()=>{await historicalReady;await window.GAO_CHEM_DB_LOAD();if(!window.GAO_CHEM_DB_READY)throw Error('Relave indisponível no banco.');const [{mergeRelaveArchive},archive]=await Promise.all([import('/relave-archive-v1.mjs?v=3'),window.GAO_RELAVE_ARCHIVE()]);return mergeRelaveArchive(all().filter(row=>/^\d{4}-\d{2}-\d{2}$/.test(row.date)).map(operationRecord),archive.rows||[],archive.excludedRows);};
// Captura o clique ANTES do roteador SPA para o React não consumir a aba Relave.
document.addEventListener('click',e=>{
 const b=e.target.closest?.('[data-relave-tab]');
 if(b){e.preventDefault();e.stopPropagation();e.stopImmediatePropagation?.();openRelave();return}
 const other=e.target.closest?.('button,a'),tabs=findChemicalTabs();
 if(isRelaveRoute()&&other&&tabs?.bar.contains(other)){
  try{window.history.replaceState(window.history.state,'',(location.pathname===ROUTE?'/quimicos':location.pathname)+location.search)}catch{}
  restoreChemicalContent();
 }
 setTimeout(ensureTab,80);
},true);
window.addEventListener('popstate',()=>setTimeout(()=>mount(),80));
window.addEventListener('hashchange',()=>setTimeout(()=>mount(),80));
// Em SPA o conteúdo pode ser reconstruído sem mudar a URL. Se #relave estiver ativo, remonta sempre que necessário.
const obs=new MutationObserver(()=>{ensureTab();if(isRelaveRoute()&&!document.getElementById('rel122')){mounted=false;setTimeout(()=>mount(),20)}});
obs.observe(document.documentElement,{childList:true,subtree:true});
(window.GAO_FORM_GUARD?.interval||setInterval)(()=>{ensureTab();if(isRelaveRoute()&&(!mounted||!document.getElementById('rel122'))&&getMountPoint())mount(true)},500);
window.addEventListener('resize',()=>fitRelave());
setTimeout(()=>{ensureTab();mount();fitRelave()},300);
})();
