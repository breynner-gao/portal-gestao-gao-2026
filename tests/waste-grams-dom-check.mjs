import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const {parseHTML}=await import(pathToFileURL(process.env.LINKEDOM_MODULE).href);
const {window,document}=parseHTML('<html><body><section id="chart"></section></body></html>');
const drawn=[];
const context=new Proxy({measureText:text=>({width:text.length*5}),fillText:text=>drawn.push(text)}, {get:(o,k)=>k in o?o[k]:()=>{}});
const element=document.createElement.bind(document);
document.createElement=name=>{
  const node=element(name);
  if(name==='canvas'){
    node.getBoundingClientRect=()=>({width:1000,height:352});
    node.getContext=()=>context;
  }
  if(name==='table'){
    const section=tag=>{const section=element(tag);section.insertRow=()=>{const row=element('tr');row.insertCell=()=>{const td=element('td');row.append(td);return td;};section.append(row);return row;};node.append(section);return section;};
    node.createTHead=()=>section('thead');node.createTBody=()=>section('tbody');
  }
  if(name==='select'){
    Object.defineProperty(node,'value',{get(){return this.querySelector('option[selected]')?.value??this.querySelector('option')?.value??'';},set(value){for(const option of this.querySelectorAll('option'))option.toggleAttribute('selected',option.value===value);}});
    node.add=option=>node.append(option);
  }
  return node;
};
Object.defineProperty(window.HTMLSelectElement.prototype,'value',{configurable:true,get(){return this.querySelector('option[selected]')?.value??this.querySelector('option')?.value??'';},set(value){for(const option of this.querySelectorAll('option'))option.toggleAttribute('selected',option.value===value);}});
window.HTMLSelectElement.prototype.add=function(option){this.append(option);};
Object.assign(globalThis,{window,document,Option:function(label,value){const option=element('option');option.textContent=label;option.value=value;return option;},ResizeObserver:class{constructor(fn){this.fn=fn;}disconnect(){}observe(){this.fn();}}});
const {mountWasteChart}=await import(process.env.WASTE_CHART_MODULE_URL||'../waste-audit-chart-v1.mjs');
const root=document.getElementById('chart');
const rows=[{d:'2026-11-05',w:'2026-S45',v:[240000,null,null,150000,100000,null,150000,null],bio:[null,100000],crm_triage:[null,10000000]}];
const inspections=[];
const update=mountWasteChart(root,rows,null,()=>{},(...args)=>inspections.push(args),()=>({perKg:.0139}),.015);
update(rows);
const get=name=>root.querySelector('[data-wa-chart-'+name+']');
assert.match(get('indicators').textContent,/25 g\/kg.*24 g\/kg.*R\$ 0,0139\/kg/);
assert.ok(drawn.includes('Evolução · gramas de resíduo por kg de roupa triada (g/kg)'));
assert.ok(drawn.includes('25 g/kg *')&&drawn.includes('24 g/kg *'));
assert.ok(drawn.includes('Custo por kg triado · centavos/kg'));
assert.equal(root.querySelector('canvas').style.height,'528px');
assert.match(get('unit').textContent,/Peso \(kg\).*Gramas por kg.*% da roupa triada/);
get('unit').value='grams';get('unit').onchange({target:get('unit')});
assert.match(get('note').textContent,/g\/kg = kg de resíduo/);
assert.ok(drawn.includes('25')&&drawn.includes('24'));
get('compare').value='company';get('compare').onchange({target:get('compare')});
assert.equal(root.querySelector('.wa-chart-legend span').hidden,false);
assert.ok(drawn.includes('Indicom · g/kg')&&drawn.includes('Bioreverse · g/kg'));
get('trend').checked=true;get('trend').onchange({target:get('trend')});
root.querySelector('.wa-chart-actions button').onclick();
assert.equal(inspections.length,1);
update(rows,'2026-11','all');
assert.match(get('indicators').textContent,/S45\/2026/);
update(rows,'2026-11','2026-S45','2026-11-05');
assert.match(get('indicators').textContent,/05\/11/);
get('unit').value='kg';get('unit').onchange({target:get('unit')});
assert.match(get('note').textContent,/Barras em kg/);
assert.match(get('indicators').textContent,/R\$ 0,0139\/kg/);
const otherWeek=[{d:'2026-11-12',w:'2026-S46',v:[300000,null,null,300000,100000,null,300000,null],bio:[null,100000],crm_triage:[null,10000000]}];
get('compare').value='total';get('compare').onchange({target:get('compare')});
drawn.length=0;
update(otherWeek,'2026-11','2026-S46','2026-11-12');
assert.match(get('indicators').textContent,/12\/11.*40 g\/kg.*30 g\/kg/);
assert.doesNotMatch(get('indicators').textContent,/25 g\/kg|24 g\/kg/);
assert.ok(drawn.includes('40 g/kg'));
assert.ok(drawn.includes('Custo por kg triado · centavos/kg'));
console.log('Interface validada: linha g/kg, custo, tendência, kg, coletoras, mês, semana ISO, dia e detalhes.');
