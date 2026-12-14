function weeklyLoadingEstimate({crm,tunnel,extractor,scope,workInProcess,relave}){
 const missing=[];
 if(scope!==true)missing.push('período e escopo comuns');
 if(workInProcess!==true)missing.push('estoque em processo');
 if(relave!==true)missing.push('conciliação do relave');
 if(!Number.isFinite(crm)||crm<=0||!Number.isFinite(tunnel)||tunnel<0||
    !Number.isFinite(extractor)||extractor<=0)missing.push('pesos válidos');
 if(missing.length)return {rate:null,status:'Dado indisponível · '+missing.join(', ')};
 const rate=100*(crm-tunnel)/extractor;
 return {rate,status:rate<0||rate>100?'Fora da faixa de 0 a 100% · conferir':'Estimativa'};
}
