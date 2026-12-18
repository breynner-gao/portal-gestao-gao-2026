// Helpers shared by the form, grouped order view and regression tests.
export function readyLineCents(quantity, price) {
  const q=String(quantity??''),p=String(price??'');
  if(!/^[1-9][0-9]{0,8}$/.test(q)||!/^\d{1,10}(\.\d{1,4})?$/.test(p))return null;
  const [whole,fraction='']=p.split('.');
  const units=BigInt(whole)*10000n+BigInt(fraction.padEnd(4,'0'));
  const cents=(BigInt(q)*units+50n)/100n;
  if(cents>BigInt(Number.MAX_SAFE_INTEGER))return null;
  return Number(cents);
}
export function readyOrderLines(raw,products) {
  if(!raw.length||raw.length>100)throw Error('A OC deve ter entre 1 e 100 itens.');
  const seen=new Set();
  return raw.map((line,index)=>{
    const key=String(line.productReference||'');
    const product=products.find(item=>item.key===key);
    if(!product)throw Error(`Selecione a peça do item ${index+1}.`);
    if(seen.has(key))throw Error('Peça repetida. Reúna a quantidade na mesma linha.');
    seen.add(key);
    if(readyLineCents(line.quantity,line.unitPrice)===null)throw Error(`Confira quantidade inteira e preço do item ${index+1}.`);
    return {productReference:key,productName:product.name,quantity:String(Number(line.quantity)),unitPrice:String(line.unitPrice)};
  });
}
export function groupReadyOrders(orders) {
  const grouped=new Map();
  for(const order of orders){
    const key=JSON.stringify([order.supplier_id,order.order_number]);
    if(!grouped.has(key))grouped.set(key,{key,number:order.order_number,supplierId:order.supplier_id,items:[]});
    grouped.get(key).items.push(order);
  }
  return [...grouped.values()].map(group=>{
    const active=group.items.filter(item=>item.status!=='CANCELADA');
    return {...group,
      pieces:group.items.reduce((sum,item)=>sum+Number(item.ordered_pieces||0),0),
      received:group.items.reduce((sum,item)=>sum+Number(item.received_pieces||0),0),
      cents:group.items.reduce((sum,item)=>sum+(readyLineCents(item.ordered_pieces,item.unit_price)??0),0),
      status:!active.length?'Cancelada':active.every(item=>Number(item.received_pieces)>=Number(item.ordered_pieces))?'Recebida':active.some(item=>Number(item.received_pieces)>0)?'Parcial':'Em andamento',
    };
  });
}
