import {buildTextileCosts,costCategories,shiftMonth} from './textile-cost-rules-v1.mjs?v=5';
import {renderTextileCosts,renderTextileCostReport,renderSpendingDetails,renderSpendingRow,spendingDetails,renderProvisionDetails,renderProvisionForm} from './textile-cost-view-v1.mjs?v=9';
import {openReport} from './relave-report-export-v1.mjs?v=2';
const csv=v=>{let t=String(v??'');if(/^[=+@\-\t\r]/.test(t))t="'"+t;return '"'+t.replace(/"/g,'""')+'"';};
const decimal=(v,d=2)=>Number(v).toLocaleString('pt-BR',{useGrouping:false,minimumFractionDigits:d,maximumFractionDigits:d});
export function createTextileCostDashboard({state,render,saveProvision}){
 let category='';
 const model=(month=state.budgetMonth)=>({
  ...buildTextileCosts(state,{month}),
  supplierProvisions:state.supplierProvisions,
  supplierProvisionsError:state.supplierProvisionsError,
  manualProvisions:state.manualProvisions,
  manualProvisionsError:state.manualProvisionsError
 });
 function exportCsv(){const m=model();const rows=[['GAO Lavanderia','Gastos mensais e provisões','Mês selecionado',m.month],[],['Mês',...costCategories.map(([,l])=>l+' realizado (R$)'),'Realizado total (R$)','Provisão pendente (R$)','Total previsto (R$)'],...m.monthly.map(r=>[r.month,...costCategories.map(([k])=>decimal(r.actual[k]/100)),decimal(r.actualTotal/100),decimal(r.plannedTotal/100),decimal((r.actualTotal+r.plannedTotal)/100)]),[],['Provisões por categoria'],['Mês',...costCategories.map(([,l])=>l+' pendente (R$)'),'Provisão total (R$)'],...m.monthly.map(r=>[r.month,...costCategories.map(([k])=>decimal(r.planned[k]/100)),decimal(r.plannedTotal/100)]),[],['Lançamentos — datas de recebimento e previsão, sem baixa financeira'],['Tipo','Data','Mês','Categoria','Produto','Ordem','Documento','Fornecedor','Quantidade','Unidade','Preço unitário (R$)','Valor (R$)','Base']];for(const [label,list] of [['Realizado',m.actual],['Provisão',m.planned]])for(const r of list.filter(r=>!r.month||m.monthly.some(m=>m.month===r.month)))rows.push([label,r.date,r.month||'Sem previsão',costCategories.find(c=>c[0]===r.category)?.[1],r.description,r.order,r.document,r.supplier,decimal(r.quantity,3),r.unit,r.price==null?'':decimal(r.price,4),decimal(r.amount/100),r.basis]);rows.push([],['Calendário financeiro'],['Tipo','Data','Categoria','Produto','Ordem','Documento','Fornecedor','Valor (R$)','Base']);
 for(const [label,list] of [['Pedido ou OS',m.commitments],['Pagamento previsto',m.payments],['Pagamento registrado',m.paid],['Sem vencimento calculado',m.unscheduled]]){
  for(const r of list.filter(r=>label==='Sem vencimento calculado'||m.monthly.some(month=>month.month===r.month))){
   rows.push([label,label==='Sem vencimento calculado'?'':r.date,costCategories.find(c=>c[0]===r.category)?.[1],r.description,r.order,r.document,r.supplier,decimal(r.amount/100),r.basis]);
  }
 }
 const blob=new Blob(['\ufeff'+rows.map(r=>r.map(csv).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='Gastos_Enxoval_'+state.budgetMonth+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
 function report(){if(!state.loaded)return;const logo=getComputedStyle(document.documentElement).getPropertyValue('--liquid-logo').trim().replace(/^url\(["']?|["']?\)$/g,'');openReport(renderTextileCostReport(model(),{category,logo}),'Gastos_Enxoval_'+state.budgetMonth,{orientation:'landscape'});}
 function changeMonth(value){
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(value))return false;
  state.budgetMonth=value;
  return true;
 }
 return {
  view:()=>renderTextileCosts(model(),{category,loaded:state.loaded,canManage:state.canManagePurchases,paymentError:state.paymentScheduleError}),
  bind(host){
   const dashboard=host.querySelector('[data-spend-dashboard]');
   if(!dashboard)return;
   const dialog=dashboard.querySelector('[data-spend-dialog]');
   if(!dialog)return;
   const rowDialog=dashboard.querySelector('[data-spend-row-dialog]');
   let opener,rowOpener,visibleRows=[];
   rowDialog?.addEventListener('close',()=>rowOpener?.focus({preventScroll:true}));
   function showDetails(target,view,selectedCategory='',month){
    opener=target;
    const selection=model(month);
    if(view==='provision'){
     visibleRows=[];
     dialog.innerHTML=renderProvisionDetails(selection,state.canManagePurchases);
     if(!dialog.open)dialog.showModal();
     return;
    }
    visibleRows=spendingDetails(selection,view==='ceiling'?'orders':view,selectedCategory).rows;
    dialog.innerHTML=renderSpendingDetails(selection,view,selectedCategory);
    dialog.showModal();
   }
   dialog.addEventListener('close',()=>opener?.focus({preventScroll:true}));
   let provisionId;
   dialog.addEventListener('submit',async event=>{
    const form=event.target.closest('[data-spend-provision-form]');
    if(!form)return;
    event.preventDefault();
    const submit=form.querySelector('[type=submit]');
    if(submit.disabled)return;
    const values=new FormData(form);
    const month=String(values.get('month')||'');
    const supplier=String(values.get('supplier')||'').trim();
    const description=String(values.get('description')||'').trim();
    const amount=String(values.get('amount')||'');
    const feedback=form.querySelector('[data-spend-provision-feedback]');
    const [reais,centavos='']=amount.split('.');
    const amountCents=Number(reais)*100+Number(centavos.padEnd(2,'0'));
    if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)||!supplier||!description||
      !/^\d{1,8}(?:\.\d{1,2})?$/.test(amount)||amountCents<1){
     feedback.hidden=false;
     feedback.textContent='Confira o mês, o fornecedor, a descrição e o valor.';
     return;
    }
    submit.disabled=true;
    feedback.hidden=true;
    try{
     await saveProvision({id:provisionId,month:month+'-01',supplier_label:supplier,description,amount_cents:amountCents});
     changeMonth(month);
     dialog.close();
     render();
     host.querySelector('[data-spend-drill="provision"][data-spend-drill-month="'+month+'"]')?.click();
    }catch{
     feedback.hidden=false;
     feedback.textContent='Falha ao confirmar a provisão. Tente novamente.';
     submit.disabled=false;
    }
   });
   dashboard.addEventListener('change',event=>{
    if(event.target.matches('[data-spend-month-input]')&&changeMonth(event.target.value))render();
    if(event.target.matches('[data-spend-filter]')){category=event.target.value;render();}
   });
   dashboard.addEventListener('click',event=>{
    const rowButton=event.target.closest('[data-spend-row]');
    if(rowButton?.hasAttribute?.('data-spend-row')){
     const row=visibleRows[Number(rowButton.dataset.spendRow)];
     if(!row||!rowDialog)return;
     rowOpener=rowButton;
     const ready=state.pieceOrders?.find(order=>order.id===row.orderId);
     rowDialog.innerHTML=renderSpendingRow(row,{canManage:state.canManagePurchases,
      readyEditable:ready&&ready.status!=='CANCELADA',factionEditable:Boolean(row.orderItemId)});
     rowDialog.showModal();
     return;
    }
    const target=event.target.closest('[data-spend-drill],[data-spend-month],[data-spend-category],[data-spend-prev],[data-spend-next],[data-spend-report],[data-spend-csv],[data-spend-new-provision]');
    if(!target)return;
    const {spendDrill,spendDrillCategory,spendDrillMonth,spendMonth,spendCategory}=target.dataset;
    if(target.dataset.spendNewProvision&&state.canManagePurchases&&saveProvision){
     if(!dialog.open)opener=target;
     provisionId=crypto.randomUUID();
     dialog.innerHTML=renderProvisionForm(target.dataset.spendNewProvision);
     if(!dialog.open)dialog.showModal();
     dialog.querySelector('[name=supplier]')?.focus();
    }else if(spendDrill){
     event.preventDefault();
     showDetails(target,spendDrill,spendDrillCategory,spendDrillMonth);
    }else if(spendMonth)showDetails(target,target.tagName==='circle'?'planned':'total','',spendMonth);
    else if(spendCategory)showDetails(target,'total',spendCategory);
    else if(target.hasAttribute('data-spend-prev')&&changeMonth(shiftMonth(state.budgetMonth,-1)))render();
    else if(target.hasAttribute('data-spend-next')&&changeMonth(shiftMonth(state.budgetMonth,1)))render();
    else if(target.hasAttribute('data-spend-report'))report();
    else if(target.hasAttribute('data-spend-csv'))exportCsv();
   });
   dashboard.addEventListener('keydown',event=>{
    const month=event.target.closest('[data-spend-month][role=button]');
    if(month&&['Enter',' '].includes(event.key)){
     event.preventDefault();
     showDetails(month,month.tagName==='circle'?'planned':'total','',month.dataset.spendMonth);
    }
   });
  }
 };
}
