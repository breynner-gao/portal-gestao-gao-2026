// Sem clients.claim(): ativar um worker não troca o controlador da página atual.
// Após clique explícito, aguardar o próprio worker ativar e só então navegar.
export async function activateUpdate(reg,{save,hasDraft,confirm,reload}){
 await save();if(hasDraft()&&!confirm('Seu rascunho está salvo. Atualizar agora?'))return false;
 const candidate=reg.waiting;if(!candidate)return false;
 const activated=candidate.state==='activated'?Promise.resolve():new Promise((resolve,reject)=>{candidate.addEventListener('statechange',()=>{if(candidate.state==='activated')resolve();else if(candidate.state==='redundant')reject(Error('A atualização não ficou disponível. Tente novamente.'));});});
 candidate.postMessage('ACTIVATE_BY_USER');await activated;reload();return true;
}
