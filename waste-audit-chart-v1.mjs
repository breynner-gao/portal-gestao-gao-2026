const companies=['INDCOM','BIOREVERSE'];
const colors=['#79baff','#54d9b1','#bc9cff','#f7c66a'];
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
      totalSorted:rows.reduce((sum,row)=>sum+(row.crm_triage?.[1]??0),0),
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
function draw(canvas,points,source){
  const bounds=canvas.getBoundingClientRect();
  if(bounds.width<1) return;
  const scale=window.devicePixelRatio||1,width=bounds.width,height=246;
  canvas.width=Math.round(width*scale);canvas.height=Math.round(height*scale);
  const ctx=canvas.getContext('2d');
  ctx.scale(scale,scale);
  const left=62,right=12,top=80,bottom=224;
  const span=(width-left-right)/Math.max(1,points.length);
  const x=index=>left+(index+.5)*span;
  const plotted=points.map(point=>({
    ...point,
    weights:[...point.weights,totalCollected(point.weights),point.triaged],
    complete:[...(source==='pdf'?point.weights.map(value=>value!==null):point.complete),point.weights.every(value=>value!==null),point.triageComplete],
  }));
  const trends=colors.map((_,series)=>trendFor(plotted,series));
  const max=Math.max(100,...plotted.flatMap(point=>point.weights.map(value=>value??0)),...trends.flatMap(trend=>trend.map(p=>p.value)));
  const ceiling=Math.ceil(max/(10**Math.floor(Math.log10(max))))*(10**Math.floor(Math.log10(max)));
  const y=value=>bottom-value/ceiling*(bottom-top);
  ctx.font='11px system-ui';
  ctx.textAlign='right';
  for(let step=0;step<=4;step++){
    const value=ceiling*step/4,row=y(value);
    ctx.strokeStyle='#344255';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(left,row);ctx.lineTo(width-right,row);ctx.stroke();
    ctx.fillStyle='#b1c1d4';ctx.fillText(money.format(value/100),left-7,row+4);
  }
  const bar=Math.max(2,Math.min(18,span*.17));
  const barCenter=(index,series)=>x(index)+(source==='triage'?0:(series-1.5)*1.25*bar);
  colors.forEach((color,series)=>{
    ctx.fillStyle=color;
    for(const [index,point] of plotted.entries()){
      const value=point.weights[series];
      if(value===null) continue;
      const center=barCenter(index,series);
      ctx.globalAlpha=point.partial ? .48 : .85;
      ctx.fillRect(center-bar/2,y(value),bar,Math.max(1,bottom-y(value)));
    }
  });
  ctx.globalAlpha=1;
  trends.forEach((trend,series)=>{
    if(!trend.length) return;
    ctx.strokeStyle=colors[series];ctx.lineWidth=2;ctx.setLineDash([5,4]);ctx.beginPath();
    ctx.moveTo(x(trend[0].index),y(trend[0].value));ctx.lineTo(x(trend[1].index),y(trend[1].value));ctx.stroke();
  });
  ctx.setLineDash([]);
  ctx.font='600 11px system-ui';
  ctx.textAlign='left';
  ctx.textBaseline='middle';
  ctx.strokeStyle='#17212f';
  ctx.lineWidth=3;
  for(const [index,point] of plotted.entries()){
    point.weights.forEach((value,series)=>{
      if(value==null) return;
      ctx.save();
      ctx.translate(barCenter(index,series),y(value)-5);
      ctx.rotate(-Math.PI/2);
      ctx.fillStyle=colors[series];
      const label=formatBarLabel(value,point.totalSorted);
      ctx.strokeText(label,0,0);
      ctx.fillText(label,0,0);
      ctx.restore();
    });
  }
}
function button(label,onClick){
  const node=document.createElement('button');node.type='button';node.textContent=label;node.onclick=onClick;return node;
}

export function mountWasteChart(root,records,annual,navigate){
  let scoped=records,documented=annual?annualChartRows(records,annual):records,month='all',week='all',day=null,source='pdf',observer;
  root.innerHTML=`<div class="wa-chart-head"><div><h3>Lixo triado e volume por coletora · kg</h3><p class="waste-sub" data-wa-chart-path></p></div>
    <label>Fonte <select data-wa-chart-source></select></label></div>
    <div class="wa-chart-legend"><span>INDCOM</span><span>BIOREVERSE</span><span class="wa-chart-total">Total das coletoras</span><span class="wa-chart-triage">Lixo triado</span><small>Linha tracejada · tendência</small></div>
    <p class="waste-sub">Rótulos em % sobre a roupa triada no CRM. Quando falta a triagem, as barras mostram o peso registrado em kg. * indica período parcial.</p>
    <div data-wa-chart-content></div><div data-wa-chart-forecast></div>`;
  const get=name=>root.querySelector('[data-wa-chart-'+name+']');
  const sourceInput=get('source');
  for(const [key,definition] of Object.entries(sources)) sourceInput.add(new Option(definition.label,key));
  sourceInput.onchange=()=>{source=sourceInput.value;render();};
  function render(){
    observer?.disconnect();
    const triageOnly=source==='triage';
    root.querySelectorAll('.wa-chart-legend span:not(.wa-chart-triage)').forEach(label=>{label.hidden=triageOnly;});
    const level=week!=='all'?'day':month!=='all'?'week':'month';
    const view=(source==='pdf'?documented:scoped).filter(row=>!triageOnly||row.v[0]!=null);
    const points=seriesFor(view,source,level),path=get('path'),content=get('content');
    path.replaceChildren();
    if(month!=='all'||week!=='all') path.append(button('Voltar aos meses',()=>navigate('all','all')),document.createTextNode(' › '));
    if(level==='day'&&month!=='all') path.append(button('Voltar às semanas de '+periodLabel(month,'month'),()=>navigate(month,'all')),document.createTextNode(' › '));
    if(day) path.append(button('Voltar aos dias da semana',()=>navigate(month,week)),document.createTextNode(' › '));
    const current=day?periodLabel(day,'day')+' · Dia selecionado':level==='day'?periodLabel(week,'week')+' · Dias':level==='week'?periodLabel(month,'month')+' · Semanas ISO':'Meses';
    path.append(document.createTextNode(current));
    content.replaceChildren();
    if(!points.length) content.textContent='Sem dados no recorte.';
    else {
      const scroll=document.createElement('div');scroll.className='wa-chart-scroll';
      const plot=document.createElement('div');plot.className='wa-chart-plot';
      plot.style.setProperty('--wa-points',points.length);
      plot.style.minWidth='max(100%, '+(74+points.length*(triageOnly?54:96))+'px)';
      const canvas=document.createElement('canvas');canvas.setAttribute('aria-hidden','true');
      const actions=document.createElement('div');actions.className='wa-chart-actions';
      const labels=document.createElement('div');labels.className='wa-chart-axis';
      const details=document.createElement('p');details.className='waste-sub';details.setAttribute('role','status');
      details.textContent=level==='week'?'Clique na semana para ver os dias.':'Selecione um período para conferir os pesos.';
      for(const point of points){
        const summary=triageOnly?point.label+' · Triagem GAO: '+formatDetail(point.triaged,point.totalSorted):point.label+' · '+companies.map((name,i)=>name+': '+formatDetail(point.weights[i],point.totalSorted)).join(' · ')+' · Total das coletoras: '+formatDetail(totalCollected(point.weights),point.totalSorted)+(point.weights.filter(value=>value!==null).length===1?' (uma coletora com dados)':'')+' · Lixo triado: '+formatDetail(point.triaged,point.totalSorted)+(point.partial?' · período parcial':'');
        const action=button('',()=>{
          if(level==='month')navigate(point.key,'all');
          else if(level==='week')navigate(month,point.key);
          else navigate(month,week,point.key);
        });
        action.setAttribute('aria-label',summary);action.title=summary;
        if(level==='day') action.setAttribute('aria-pressed',String(point.key===day));
        if(point.key===day) details.textContent=summary;
        action.onfocus=()=>{details.textContent=summary;};
        actions.append(action);
        const label=document.createElement('span');label.textContent=point.label+(point.partial?' *':'');labels.append(label);
      }
      plot.append(canvas,actions,labels);scroll.append(plot);content.append(scroll,details);
      const current=new ResizeObserver(()=>{if(!root.isConnected){current.disconnect();return;}draw(canvas,points,source);});
      observer=current;current.observe(plot);
    }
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
  return (selected,monthFilter='all',weekFilter='all',dayFilter=null)=>{
    scoped=selected;
    documented=annual&&(monthFilter==='all'||monthFilter.startsWith('2026-'))
      ?annualChartRows(selected,annual).filter(row=>(monthFilter==='all'||row.d.startsWith(monthFilter))&&(weekFilter==='all'||row.w===weekFilter))
      :selected;
    month=monthFilter;week=weekFilter;day=dayFilter;render();
  };
}
