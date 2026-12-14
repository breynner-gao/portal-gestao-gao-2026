export const views=[
  ['painel','Painel da operação'],
  ['return','Mercado para Depósito'],
  ['supply','Depósito para Mercado'],
  ['pendencias','Pendências'],
  ['recepcao','Recepção e nota fiscal'],
  ['ficha','Ficha técnica'],
  ['quarentena','Quarentena e qualidade'],
  ['rfid','Cadastro RFID e destino'],
  ['chip','Avaliação de peças usadas'],
  ['costura','Costura'],
  ['retorno','Retorno da costura'],
  ['descarte','Descarte'],
  ['cliente','Cliente novo e comanda'],
  ['compras','Compras e portais'],
  ['configuracoes','Configurações e histórico'],
  ['produtividade','Produtividade diária']
];

export const newFilters=()=>({product:'',direction:'',start:'',end:'',responsible:''});

export function movementRows(proposals, requests, events, balances, version, weeklyStock=new Map()) {
  const key=row=>row.direction+'|'+row.product_key;
  const moved=new Map();
  const latest=new Map();
  const fulfilled=new Set();
  const netSupply=new Map();
  const requestsById=new Map(requests.map(row=>[row.id,row]));
  const eventIds=new Set();
  for(const event of events){
    if(event.id && eventIds.has(event.id))continue;
    if(event.id)eventIds.add(event.id);
    const previous=latest.get(event.request_id);
    if(!previous||Date.parse(event.occurred_at)>Date.parse(previous.occurred_at))latest.set(event.request_id,event);
    moved.set(event.request_id,(moved.get(event.request_id)||0)+event.quantity);
    if(Date.parse(event.stock_version)!==Date.parse(version))continue;
    if(event.remaining===0)fulfilled.add(event.request_id);
    const request=requestsById.get(event.request_id);
    if(request){
      const delta=request.direction==='supply'?event.quantity:-event.quantity;
      netSupply.set(request.product_key,(netSupply.get(request.product_key)||0)+delta);
    }
  }
  const saved=new Map();
  for(const row of requests) {
    if(!saved.has(key(row)) && (row.planned>(moved.get(row.id)||0)||fulfilled.has(row.id)||Date.parse(row.snapshot_version)===Date.parse(version))) {
      saved.set(key(row),row);
    }
  }
  const eligible=new Map(balances.filter(row=>Date.parse(row.snapshot_version)===Date.parse(version))
    .map(row=>[row.product_key,row]));
  const shownRequests=new Set();
  const shownProposals=new Set();
  const merged=[];
  for(const proposal of proposals){
    const proposalKey=key(proposal);
    if(shownProposals.has(proposalKey))continue;
    shownProposals.add(proposalKey);
    const request=saved.get(proposalKey);
    if(request)shownRequests.add(request.id);
    merged.push({...proposal,...request});
  }
  for(const request of requests){
    if(shownRequests.has(request.id))continue;
    shownRequests.add(request.id);
    merged.push(request);
  }
  return merged.map(row=>{
    const done=moved.get(row.id)||0;
    const fromDepot=row.direction==='supply';
    const source=fromDepot?'depot':'market';
    const counted=eligible.get(row.product_key);
    const weekly=weeklyStock.get(row.product_key);
    const delta=netSupply.get(row.product_key)||0;
    const available=weekly?Math.max(0,weekly[source]+(fromDepot?-delta:delta)):null;
    return {...row,done,remaining:row.planned-done,lastUnmoved:latest.get(row.id)?.quantity===0,eligible:counted?.[source]??available};
  });
}

export function invoiceFromXml(text, Parser=globalThis.DOMParser) {
  if(/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('O XML contém declarações incompatíveis com a NF-e.');
  const doc=new Parser().parseFromString(text,'application/xml');
  const by=(node,name)=>node?.getElementsByTagNameNS('*',name);
  const get=(node,name)=>by(node,name)?.[0]?.textContent.trim()||'';
  const invoice=by(doc,'infNFe')?.[0];
  const key=invoice?.getAttribute('Id')?.replace(/^NFe/,'');
  const issuer=by(invoice,'emit')?.[0];
  const number=get(invoice,'nNF');
  if(by(doc,'parsererror').length||!/^\d{44}$/.test(key||'')||!number||!issuer)throw Error('Selecione um XML válido de NF-e.');
  const items=[...by(invoice,'det')].map(row=>{
    const product=by(row,'prod')[0];
    return {line:Number(row.getAttribute('nItem')),code:get(product,'cProd'),name:get(product,'xProd'),
      unit:get(product,'uCom'),amount:get(product,'qCom')};
  });
  if(!items.length)throw Error('A NF-e não contém itens.');
  return {key,number,issuer:get(issuer,'xNome'),taxId:get(issuer,'CNPJ'),items};
}
