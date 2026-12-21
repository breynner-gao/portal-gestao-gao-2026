const companies=['INDCOM','BIOREVERSE'];
const colors=['#79baff','#54d9b1','#bc9cff','#f7c66a'];
const costColor='#ff9bb9';
const costNumber=new Intl.NumberFormat('pt-BR',{minimumFractionDigits:4,maximumFractionDigits:4});
export const formatWasteCostBRL=cost=>cost==null?'Sem base':'R$ '+costNumber.format(cost)+'/kg';
const centsNumber=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2});
export function formatWasteCostCents(cost, unavailable='Sem base') {
  if (!Number.isFinite(cost)) return unavailable;
  const cents=centsNumber.format(cost*100);
  return cents+(cents==='1'?' centavo/kg':' centavos/kg');
}
const sources={
  triage:{label:'GAO · triagem de resíduos',indices:[]},
  semand:{label:'SEMAND · peso considerado',indices:[3,4]},
  pdf:{label:'Documentos · peso apurado',indices:[6,10]},
};
const units={month:'mês',week:'semana ISO',day:'dia'};
const money=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2});
const percent=new Intl.NumberFormat('pt-BR',{style:'percent',minimumFractionDigits:2,maximumFractionDigits:2});
const shortDate=new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'2-digit',timeZone:'UTC'});
const shortMonth=new Intl.DateTimeFormat('pt-BR',{month:'short',year:'numeric',timeZone:'UTC'});
const asDate=value=>new Date(value+'T12:00:00Z');
const iso=date=>date.toISOString().slice(0,10);
const shift=(date,n)=>{const result=new Date(date);result.setUTCDate(result.getUTCDate()+n);return result;};
const formatKg=value=>value==null?'Sem registro':money.format(value/100)+' kg';

export const formatBarLabel=(weight,base)=>weight==null?'—':base>0?percent.format(weight/base):formatKg(weight);
const formatDetail=(weight,base)=>formatKg(weight)+(weight!=null&&base>0?' ('+formatBarLabel(weight,base)+')':'');

export function wasteGramsPerTriagedKg(weight,sorted){
  return Number.isFinite(weight)&&weight>=0&&Number.isFinite(sorted)&&sorted>0?1000*weight/sorted:null;
}
export const formatWasteGrams=value=>Number.isFinite(value)?money.format(value)+' g/kg':'Sem base CRM';

export function wasteIndicatorRows(points){
  return points.map(point=>({
    label:point.label+(point.partial?' *':''),
    collected:formatWasteGrams(wasteGramsPerTriagedKg(totalCollected(point.weights),point.totalSorted)),
    gao:formatWasteGrams(wasteGramsPerTriagedKg(point.triaged,point.totalSorted)),
    cost:formatWasteCostBRL(point.triageCost.perKg),
    coverage:point.partial||point.rows.some(row=>row.crm_triage?.[1]==null)||point.weights.some(value=>value==null)
      ?'Base parcial / conferir cobertura':'Base do período',
  }));
}

function periodLabel(key,level){
  if(level==='month') return shortMonth.format(asDate(key+'-01'));
  if(level==='week') return key.replace(/^(\d{4})-S(\d+)$/,'S$2/$1');
  return shortDate.format(asDate(key));
}
function periodKey(row,level){
  if(level==='month') return row.d.slice(0,7);
  return level==='week'?row.w:row.d;
}
export function annualChartRows(records,annual){
  const byDate=new Map();
  const add=(day,week,weight,company)=>{
    if(!day||!week||weight==null) return;
    if(!byDate.has(day)) byDate.set(day,{d:day,w:week,v:Array(8).fill(null),documentWeights:[null,null]});
    const amounts=byDate.get(day).documentWeights;
    amounts[company]=(amounts[company]??0)+weight;
  };
  for(const [day,week,, ,weight] of annual.indicom) add(day,week,weight,0);
  for(const [day,week,,weight] of annual.bioreverse) add(day,week,weight,1);
  for(const row of records) {
    if(!row.d.startsWith('2026-')) continue;
    const documented=byDate.get(row.d);
    byDate.set(row.d,{...row,documentWeights:documented?.documentWeights??[null,null]});
  }
  return [...byDate.values()].sort((a,b)=>a.d.localeCompare(b.d));
}
const totalCollected=weights=>weights.some(value=>value!==null)?weights.reduce((sum,value)=>sum+(value??0),0):null;

export function seriesFor(records,source,level){
  const groups=new Map();
  for(const record of records){
    const key=periodKey(record,level);
    if(!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(record);
  }
  return [...groups].map(([key,rows])=>{
    const expected=level==='month'?new Date(Date.UTC(+key.slice(0,4),+key.slice(5,7),0)).getUTCDate():level==='week'?7:1;
    const values=source==='triage'?[[],[]]:sources[source].indices.map((index,company)=>rows.map(r=>source==='pdf'&&r.documentWeights?r.documentWeights[company]:index===10?r.bio?.[1]??null:r.v[index]));
    const triage=rows.map(row=>row.v[0]).filter(value=>value!==null);
    return {
      totalSorted:rows.some(row=>row.crm_triage?.[1]!=null)
        ?rows.reduce((sum,row)=>sum+(row.crm_triage?.[1]??0),0):null,
      triaged:triage.length?triage.reduce((sum,value)=>sum+value,0):null,
      triageComplete:triage.length===expected,
      key,rows,label:periodLabel(key,level),partial:rows.length<expected,
      weights:values.map(series=>series.some(value=>value!==null)?series.reduce((sum,value)=>sum+(value??0),0):null),
      complete:values.map(series=>series.length===expected&&series.every(value=>value!==null)),
    };
  });
}
export function trendFor(points,company){
  const samples=points.flatMap((point,index)=>point.complete[company]?[{x:index,y:point.weights[company]}]:[]);
  if(samples.length<2) return [];
  const meanX=samples.reduce((sum,point)=>sum+point.x,0)/samples.length;
  const meanY=samples.reduce((sum,point)=>sum+point.y,0)/samples.length;
  const slope=samples.reduce((sum,point)=>sum+(point.x-meanX)*(point.y-meanY),0)/
    samples.reduce((sum,point)=>sum+(point.x-meanX)**2,0);
  const first=samples[0].x,last=samples.at(-1).x;
  return [first,last].map(index=>({index,value:Math.max(0,meanY+slope*(index-meanX))}));
}
function projectionDates(last,level){
  const cutoff=asDate(last);
  if(level==='month') return [1,2,3].map(n=>shortMonth.format(new Date(Date.UTC(cutoff.getUTCFullYear(),cutoff.getUTCMonth()+n,1))));
  if(level==='week'){
    const first=shift(cutoff,((8-cutoff.getUTCDay())%7)||7);
    return [0,7,14].map(n=>shortDate.format(shift(first,n))+' a '+shortDate.format(shift(first,n+6)));
  }
  return [1,2,3].map(n=>shortDate.format(shift(cutoff,n)));
}
export function forecastFor(records,source,level){
  if(!records.length||source==='pdf'||source==='triage') return null;
  const periods=seriesFor(records,source,level);
  const averages=companies.map((_,company)=>{
    const complete=periods.filter(period=>period.complete[company]).slice(-4);
    return complete.length<3?null:Math.round(complete.reduce((sum,period)=>sum+period.weights[company],0)/complete.length);
  });
  if(averages.every(value=>value===null)) return null;
  return {averages,labels:projectionDates(records.at(-1).d,level),cutoff:records.at(-1).d};
}
function drawTriageCost(ctx,points,x,left,right,top,bottom,target){
  const costs=points.map(point=>point.triageCost.perKg);
  const max=Math.max(target,...costs.filter(value=>value!=null));
  const ceiling=max>0?max*1.15:1;
  const y=value=>bottom-14-value/ceiling*(bottom-top-55);

  ctx.fillStyle='#222b3a';
  ctx.fillRect(left,top,right-left,bottom-top);
  ctx.fillStyle=costColor;
  ctx.font='600 11px system-ui';
  ctx.textAlign='left';
  ctx.fillText('Custo por kg triado · centavos/kg',left+10,top+17);
  ctx.strokeStyle='#394558';
  ctx.lineWidth=1;
  ctx.beginPath();
  ctx.moveTo(left,bottom-14);
  ctx.lineTo(right,bottom-14);
  ctx.stroke();
  ctx.strokeStyle='#d9ccf9';
  ctx.setLineDash([4,4]);
  ctx.beginPath();
  ctx.moveTo(left,y(target));
  ctx.lineTo(right,y(target));
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle=costColor;
  ctx.lineWidth=2.5;
  ctx.beginPath();
  costs.forEach((cost,index)=>{
    if(cost==null) return;
    if(index===0||costs[index-1]==null) ctx.moveTo(x(index),y(cost));
    else ctx.lineTo(x(index),y(cost));
  });
  ctx.stroke();

  ctx.textAlign='center';
  ctx.font='600 12px system-ui';
  costs.forEach((cost,index)=>{
    const center=x(index);
    if(cost==null){
      ctx.fillStyle='#aebacc';
      ctx.fillText('Sem base',center,bottom-20);
      return;
    }
    const row=y(cost);
    ctx.beginPath();
    ctx.arc(center,row,4,0,2*Math.PI);
    ctx.fillStyle=costColor;
    ctx.fill();
    const incomplete=points[index].triageCost.missing?.length||points[index].triageCost.dayLimit;
    const caption=formatWasteCostCents(cost)+(incomplete?' *':'');
    const width=ctx.measureText(caption).width+12;
    ctx.fillStyle='#222b3a';
    ctx.fillRect(center-width/2,row-23,width,17);
    ctx.fillStyle=costColor;
    ctx.fillText(caption,center,row-10);
  });
}

export function wasteGramSeries(points,shown){
  return shown.map(index=>({index,values:points.map(point=>{
    const weight=[...point.weights,totalCollected(point.weights),point.triaged][index];
    return wasteGramsPerTriagedKg(weight,point.totalSorted);
  })}));
}

function drawGramsLine(ctx,points,series,x,left,right,top,bottom,showTrend){
  const max=Math.max(1,...series.flatMap(line=>line.values.filter(Number.isFinite)));
  const y=value=>bottom-26-value/(max*1.2)*(bottom-top-65);
  ctx.fillStyle='#192b36';ctx.fillRect(left,top,right-left,bottom-top);
  ctx.font='600 11px system-ui';ctx.fillStyle='#dcebf4';ctx.textAlign='left';
  ctx.fillText('Evolução · gramas de resíduo por kg de roupa triada (g/kg)',left+10,top+17);
  const names=['Indicom','Bioreverse','Coletoras','Lixo GAO'];
  series.forEach((line,position)=>{
    ctx.fillStyle=colors[line.index];
    ctx.fillText(names[line.index]+' · g/kg',left+10+position*170,top+34);
    ctx.strokeStyle=colors[line.index];ctx.lineWidth=2.5;ctx.setLineDash([]);ctx.beginPath();
    line.values.forEach((value,index)=>{
      if(value==null)return;
      if(index===0||line.values[index-1]==null)ctx.moveTo(x(index),y(value));
      else ctx.lineTo(x(index),y(value));
    });ctx.stroke();
    if(showTrend){
      const trend=trendFor(points.map((point,index)=>({weights:[line.values[index]],complete:[
        !point.partial&&line.values[index]!=null&&point.rows.every(row=>row.crm_triage?.[1]!=null)
        &&(line.index===2?point.complete.every(Boolean):line.index===3?point.triageComplete:point.complete[line.index]),
      ]})),0);
      if(trend.length){ctx.setLineDash([5,4]);ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(x(trend[0].index),y(trend[0].value));ctx.lineTo(x(trend[1].index),y(trend[1].value));ctx.stroke();ctx.setLineDash([]);}
    }
    line.values.forEach((value,index)=>{
      if(value==null)return;
      const cx=x(index),cy=y(value);
      ctx.beginPath();ctx.arc(cx,cy,3.5,0,Math.PI*2);ctx.fillStyle=colors[line.index];ctx.fill();
      const partial=points[index].partial||points[index].rows.some(row=>row.crm_triage?.[1]==null)
        ||(line.index===2&&points[index].weights.some(weight=>weight==null));
      const caption=formatWasteGrams(value)+(partial?' *':'');
      const labelY=Math.min(bottom-7,Math.max(top+49,cy+(position===0?-9:16)));
      ctx.textAlign='center';
      const width=ctx.measureText(caption).width+8;
      ctx.fillStyle='#192b36';ctx.fillRect(cx-width/2,labelY-11,width,14);
      ctx.fillStyle=colors[line.index];ctx.fillText(caption,cx,labelY);ctx.textAlign='left';
    });
  });
}

function draw(canvas,points,shown,metric,showTrend,showCost,target){
  const bounds=canvas.getBoundingClientRect();
  if(bounds.width<1) return;
  const gramSeries=wasteGramSeries(points,shown);
  const showGrams=gramSeries.some(line=>line.values.some(Number.isFinite));
  const scale=window.devicePixelRatio||1,width=bounds.width,height=(showCost?352:246)+(showGrams?176:0);
  canvas.style.height=height+'px';
  canvas.width=Math.round(width*scale);canvas.height=Math.round(height*scale);
  const ctx=canvas.getContext('2d');
  ctx.scale(scale,scale);
  const left=70,right=18,top=28,bottom=showCost?215:224;
  const span=(width-left-right)/Math.max(1,points.length);
  const x=index=>left+(index+.5)*span;
  const plotted=points.map(point=>{
    const weights=[...point.weights,totalCollected(point.weights),point.triaged];
    return {...point,
      weights:weights.map(value=>metric==='grams'?wasteGramsPerTriagedKg(value,point.totalSorted):metric==='percent'?(value!=null&&point.totalSorted>0?value/point.totalSorted:null):value),
      complete:[...point.weights.map(value=>value!==null),point.weights.every(value=>value!==null),point.triageComplete],
    };
  });
  const trends=shown.map(series=>showTrend?trendFor(plotted.map(point=>({
    ...point,complete:point.complete.map((complete,index)=>complete&&!point.partial&&point.weights[index]!=null),
  })),series):[]);
  const max=Math.max(metric==='percent'?.0001:100,...plotted.flatMap(point=>shown.map(index=>point.weights[index]??0)),
    ...trends.flatMap(trend=>trend.map(point=>point.value)));
  const magnitude=10**Math.floor(Math.log10(max));
  const ceiling=Math.ceil(max/magnitude)*magnitude;
  const y=value=>bottom-value/ceiling*(bottom-top);
  ctx.font='11px system-ui';
  ctx.textAlign='right';
  for(let step=0;step<=4;step++){
    const value=ceiling*step/4,row=y(value);
    ctx.strokeStyle='#344255';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(left,row);ctx.lineTo(width-right,row);ctx.stroke();
    ctx.fillStyle='#b1c1d4';ctx.fillText(metric==='percent'?percent.format(value):money.format(metric==='grams'?value:value/100),left-7,row+4);
  }
  const bar=Math.min(48,span*.27);
  const barCenter=(index,position)=>x(index)+(position-(shown.length-1)/2)*1.25*bar;
  shown.forEach((series,position)=>{
    ctx.fillStyle=colors[series];
    for(const [index,point] of plotted.entries()){
      const value=point.weights[series];
      if(value===null) continue;
      const center=barCenter(index,position);
      ctx.globalAlpha=point.partial ? .48 : .85;
      ctx.fillRect(center-bar/2,y(value),bar,Math.max(1,bottom-y(value)));
    }
  });
  ctx.globalAlpha=1;
  trends.forEach((trend,series)=>{
    if(!trend.length) return;
    ctx.strokeStyle=colors[shown[series]];ctx.lineWidth=2;ctx.setLineDash([5,4]);ctx.beginPath();
    ctx.moveTo(x(trend[0].index),y(trend[0].value));ctx.lineTo(x(trend[1].index),y(trend[1].value));ctx.stroke();
  });
  ctx.setLineDash([]);
  if(showCost) drawTriageCost(ctx,points,x,left,width-right,236,346,target);
  if(showGrams)drawGramsLine(ctx,points,gramSeries,x,left,width-right,showCost?362:252,height-6,showTrend);
  ctx.font='600 11px system-ui';
  ctx.textAlign='center';
  for (const [index,point] of plotted.entries()) {
    shown.forEach((series,position)=>{
      const value=point.weights[series];
      if (value==null) return;
      const caption=metric==='percent'?percent.format(value):money.format(metric==='grams'?value:value/100);
      const room=span/shown.length-6;
      if(ctx.measureText(caption).width<=room){
        ctx.fillStyle=colors[series];
        ctx.fillText(caption,barCenter(index,position),y(value)-7,Math.max(1,room));
      }
    });
  }
}
function button(label,onClick){
  const node=document.createElement('button');node.type='button';node.textContent=label;node.onclick=onClick;return node;
}

export function hospitalWasteGrams(period){
  const {hospitalWasteKg:waste,hospitalSortedKg:sorted,samePeriod,validated}=period??{};
  return samePeriod===true&&validated===true&&Number.isFinite(waste)&&waste>=0&&Number.isFinite(sorted)&&sorted>0?1000*waste/sorted:null;
}

export function mountWasteChart(root,records,annual,navigate,inspect,readTriageCost,target){
  let scoped=records,documented=annual?annualChartRows(records,annual):records,month='all',week='all',day=null,viewMode='monthly',source='pdf',metric='kg',comparison='total',showTrend=false,observer,previousWindow;
  root.innerHTML=`<div class="wa-chart-head"><div><h3>Pesos de resíduos e custo por kg triado</h3><p class="waste-sub" data-wa-chart-path></p></div>
    <div class="waste-audit-mode">
      <label>Comparar <select data-wa-chart-compare><option value="total">Coletoras × GAO</option><option value="company">Indicom × Bioreverse</option></select></label>
      <label>Unidade <select data-wa-chart-unit><option value="kg">Peso (kg)</option><option value="grams">Gramas por kg de roupa (g/kg)</option><option value="percent">% da roupa triada</option></select></label>
    </div></div>
    <div class="wa-chart-legend"><span>Indicom</span><span>Bioreverse</span><span class="wa-chart-total">Total das coletoras</span><span class="wa-chart-triage">Lixo GAO</span></div>
    <p class="waste-sub" data-wa-chart-note></p>
    <div data-wa-chart-content></div>
    <div style="overflow-x:auto" data-wa-chart-indicators></div>
    <details><summary>Fontes, tendência e projeção</summary>
      <label>Fonte <select data-wa-chart-source></select></label>
      <label><input type="checkbox" data-wa-chart-trend> Mostrar tendência dos períodos completos</label>
      <div data-wa-chart-forecast></div>
    </details>`;
  const get=name=>root.querySelector('[data-wa-chart-'+name+']');
  const sourceInput=get('source');
  for(const [key,definition] of Object.entries(sources)) sourceInput.add(new Option(definition.label,key));
  sourceInput.value=source;
  sourceInput.onchange=()=>{source=sourceInput.value;render();};
  get('compare').onchange=event=>{comparison=event.target.value;render();};
  get('unit').onchange=event=>{metric=event.target.value;render();};
  get('trend').onchange=event=>{showTrend=event.target.checked;render();};
  function render(){
    observer?.disconnect();
    const triageOnly=source==='triage';
    const shown=triageOnly?[3]:comparison==='company'?[0,1]:[2,3];
    get('compare').disabled=triageOnly;
    root.querySelectorAll('.wa-chart-legend span').forEach((label,index)=>{label.hidden=!shown.includes(index);});
    get('note').textContent=sources[source].label+' · '+(metric==='kg'
      ?'Barras em kg · * período parcial. Clique no período para detalhar.'
      :metric==='grams'?'g/kg = kg de resíduo × 1.000 ÷ kg de roupa triada no CRM do mesmo período. * período parcial.'
      :'% = peso do resíduo ÷ roupa triada no CRM. Sem base no CRM, a barra não é exibida. * período parcial.');
    const level=week!=='all'?'day':month!=='all'||viewMode==='weekly'?'week':'month';
    const view=(source==='pdf'?documented:scoped).filter(row=>!triageOnly||row.v[0]!=null);
    const points=seriesFor(view,source,level).map(point=>{
      const selection=level==='month'?[point.key,'all']:level==='week'?[month,point.key]:[month,week,point.key];
      const triageCost=readTriageCost(level,selection);
      return {...point,selection,triageCost,hospitalGrams:level==='month'?hospitalWasteGrams(triageCost.hospital):null};
    });
    const showCost=points.some(point=>point.triageCost.perKg!=null);
    get('note').textContent+=' Faixa g/kg: linhas por período na mesma seleção; lacunas não viram zero. A opção de tendência adiciona o ajuste tracejado dos períodos completos.';
    get('note').textContent+=showCost?' Linha tracejada na faixa de custo: meta de '+formatWasteCostCents(target)+'.':
      ' Sem base de custo por kg triado no recorte.';
    if(level==='month')get('note').textContent+=' Resíduo hospitalar por kg de roupa hospitalar triada (g/kg): '+(points.some(point=>point.hospitalGrams!=null)?'consulte cada mês.':'dado indisponível.');
    const path=get('path'),content=get('content');
    path.replaceChildren();
    if(month!=='all'||week!=='all'||viewMode==='weekly') path.append(button('Voltar aos meses',()=>navigate('all','all')),document.createTextNode(' › '));
    if(level==='day'&&month!=='all') path.append(button('Voltar às semanas de '+periodLabel(month,'month'),()=>navigate(month,'all')),document.createTextNode(' › '));
    if(day) path.append(button('Voltar aos dias da semana',()=>navigate(month,week)),document.createTextNode(' › '));
    const current=day?periodLabel(day,'day')+' · Dia selecionado':level==='day'?periodLabel(week,'week')+' · Dias':level==='week'?(month==='all'?'Semanas ISO':periodLabel(month,'month')+' · Semanas ISO'):'Meses';
    path.append(document.createTextNode(current));
    const windowKey=level+'|'+month+'|'+week;
    const previousScroll=content.querySelector('.wa-chart-scroll')?.scrollLeft??0;
    const sameWindow=previousWindow===windowKey;
    previousWindow=windowKey;
    content.replaceChildren();
    if(!points.length) content.textContent='Sem dados no recorte.';
    else {
      const scroll=document.createElement('div');scroll.className='wa-chart-scroll';
      const plot=document.createElement('div');plot.className='wa-chart-plot';
      plot.style.setProperty('--wa-points',points.length);
      plot.classList.toggle('wa-chart-with-cost',showCost);
      const pointWidth=showCost?108:triageOnly?54:96;
      plot.style.minWidth='max(100%, '+(88+points.length*pointWidth)+'px)';
      const canvas=document.createElement('canvas');canvas.setAttribute('aria-hidden','true');
      const actions=document.createElement('div');actions.className='wa-chart-actions';
      const labels=document.createElement('div');labels.className='wa-chart-axis';
      const details=document.createElement('p');details.className='waste-sub';details.setAttribute('role','status');
      details.textContent='Clique nas barras ou nos pontos da linha para conferir o período.';
      for(const point of points){
        const summary=triageOnly?point.label+' · Triagem GAO: '+formatDetail(point.triaged,point.totalSorted):point.label+' · '+companies.map((name,i)=>name+': '+formatDetail(point.weights[i],point.totalSorted)).join(' · ')+' · Total das coletoras: '+formatDetail(totalCollected(point.weights),point.totalSorted)+(point.weights.filter(value=>value!==null).length===1?' (uma coletora com dados)':'')+' · Lixo triado: '+formatDetail(point.triaged,point.totalSorted)+(point.partial?' · período parcial':'');
        const triageCost=point.triageCost.perKg;
        const caption=summary+' · Coletoras: '+formatWasteGrams(wasteGramsPerTriagedKg(totalCollected(point.weights),point.totalSorted))+' · Lixo GAO: '+formatWasteGrams(wasteGramsPerTriagedKg(point.triaged,point.totalSorted))+' · Custo por kg triado: '+formatWasteCostBRL(triageCost)+' ('+formatWasteCostCents(triageCost)+')'+
          (point.triageCost.missing?.length||point.triageCost.dayLimit?' · parcial':'')+
          (level==='month'?' · Resíduo hospitalar: '+(point.hospitalGrams==null?'dado indisponível':point.hospitalGrams.toLocaleString('pt-BR',{maximumFractionDigits:2})+' g/kg de roupa hospitalar triada'):'');
        const action=button('',()=>inspect(point,level,source,point.selection));
        action.setAttribute('aria-haspopup','dialog');
        action.setAttribute('aria-label','Conferir '+caption);action.title=caption;
        if(level==='day') action.setAttribute('aria-pressed',String(point.key===day));
        if(point.key===day) details.textContent=caption;
        action.onfocus=()=>{details.textContent=caption;};
        actions.append(action);
        const label=document.createElement('span');label.textContent=point.label+(point.partial?' *':'');
        if(level==='month'&&point.hospitalGrams!=null){
          const hospital=document.createElement('small');hospital.style.display='block';
          hospital.textContent=point.hospitalGrams.toLocaleString('pt-BR',{maximumFractionDigits:2})+' g/kg hospitalar';label.append(hospital);
        }
        labels.append(label);
      }
      plot.append(canvas,actions,labels);scroll.append(plot);content.append(scroll,details);
      if(sameWindow) scroll.scrollLeft=previousScroll;
      else if(level==='week'&&month==='all') scroll.scrollLeft=scroll.scrollWidth;
      const current=new ResizeObserver(()=>{if(!root.isConnected){current.disconnect();return;}draw(canvas,points,shown,metric,showTrend,showCost,target);});
      observer=current;current.observe(plot);
    }
    const indicators=get('indicators');
    indicators.replaceChildren();
    const indicatorTable=document.createElement('table');
    indicatorTable.style.width='100%';
    const tableCaption=document.createElement('caption');
    tableCaption.textContent='Gramas de resíduo e custo por kg de roupa triada · mesma seleção do gráfico';
    indicatorTable.append(tableCaption);
    const head=indicatorTable.createTHead().insertRow();
    for(const label of ['Período','Coletoras · g/kg','Lixo GAO · g/kg','Custo · R$/kg','Cobertura']){
      const th=document.createElement('th');th.scope='col';th.textContent=label;head.append(th);
    }
    const body=indicatorTable.createTBody();
    for(const row of wasteIndicatorRows(points)){
      const tr=body.insertRow();
      for(const value of [row.label,row.collected,row.gao,row.cost,row.coverage])tr.insertCell().textContent=value;
    }
    indicators.append(indicatorTable);
    const forecast=get('forecast'),estimate=forecastFor(records,source,level);
    forecast.replaceChildren();
    if(triageOnly) return;
    const title=document.createElement('h4');title.textContent='Projeção por '+units[level];forecast.append(title);
    const note=document.createElement('p');note.className='waste-sub';
    if(!estimate){
      note.textContent=source==='pdf'?'Tendência dos pesos documentados. Selecione SEMAND para projetar com períodos completos.':'Dados insuficientes para projetar este período.';
      forecast.append(note);return;
    }
    note.textContent='Base até '+shortDate.format(asDate(estimate.cutoff))+'. Média dos últimos 3 a 4 períodos completos por coletora. * Período parcial.';
    const list=document.createElement('div');list.className='wa-chart-projections';
    for(const label of estimate.labels){
      const tile=document.createElement('div');tile.className='waste-kpi';
      const caption=document.createElement('strong');caption.textContent=label;tile.append(caption);
      for(const [index,name] of companies.entries()){
        const metric=document.createElement('small');metric.textContent=name+' · '+(estimate.averages[index]===null?'Base insuficiente':formatKg(estimate.averages[index]));tile.append(metric);
      }
      list.append(tile);
    }
    forecast.append(note,list);
  }
  return (selected,monthFilter='all',weekFilter='all',dayFilter=null,mode='monthly')=>{
    scoped=selected;
    documented=annual&&(monthFilter==='all'||monthFilter.startsWith('2026-'))
      ?annualChartRows(selected,annual).filter(row=>(monthFilter==='all'||row.d.startsWith(monthFilter))&&(weekFilter==='all'||row.w===weekFilter))
      :selected;
    month=monthFilter;week=weekFilter;day=dayFilter;viewMode=mode;render();
  };
}
