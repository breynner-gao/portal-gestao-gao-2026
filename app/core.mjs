export const day=(date=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
export const time=value=>value?new Date(value).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit',timeZone:'America/Sao_Paulo'}):'—';
export const done=t=>['CONCLUIDO','CONCLUIDO_COM_FALHA','NAO_ENTREGUE','NAO_HOUVE_ENTREGA','NAO_REALIZADA','CANCELADO','CONCLUIDA','CANCELADA','LOCAL_DONE','LOCAL_CLOSED','LOCAL_REVIEW'].includes(t.status);
export const performed=t=>['CONCLUIDO','CONCLUIDO_COM_FALHA','CONCLUIDA','LOCAL_DONE'].includes(t.status);
export function late(t,now=new Date()){return !done(t)&&!t.timing_pending&&!!t.window_end&&new Date(t.service_date+'T'+t.window_end+'-03:00')<now;}
export const lack=(par,stock)=>Math.max(0,Number(par)-Number(stock||0));
export const total=bags=>bags.reduce((n,b)=>n+Math.round(Number(b.weight)*1000),0)/1000;
export function weight(value){const n=Number(String(value).replace(',','.'));if(!Number.isFinite(n)||n<=0||n>500)throw Error('Informe um peso entre 0,001 e 500 kg.');return Math.round(n*1000)/1000;}
export function deliveryPayload(task,draft){
 if(!draft.receiver?.trim())throw Error('Informe quem recebeu.');
 if(!draft.signature?.startsWith('data:image/png;base64,'))throw Error('Peça a assinatura antes de finalizar.');
 const items=task.items.map(i=>{const x=draft.items?.[i.product_id];if(!x||x.stock===''||x.delivered===''||!/^\d+$/.test(String(x.stock))||!/^\d+$/.test(String(x.delivered)))throw Error('Preencha NO SETOR e ENTREGUE de todas as peças. Use 0 quando necessário.');return{product_id:i.product_id,stock:Number(x.stock),delivered:Number(x.delivered)};});
 if(!items.length)throw Error('A programação não tem peças. Solicite a revisão do gestor.');
 return{items,receiver:draft.receiver.trim(),signature:draft.signature,started_at:draft.started_at,revision:task.revision};
}
export function nextQueue(queue,user){const blocked=new Set();return queue.filter(x=>x.user===user).sort((a,b)=>a.sequence-b.sequence).filter(x=>{if(x.state==='error'||x.state==='review'){blocked.add(x.task_id);return false;}return x.state==='pending'&&!blocked.has(x.task_id);});}
export const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
