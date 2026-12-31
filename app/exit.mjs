// A troca de conta nunca descarta rascunhos nem abandona envios locais.
export async function leaveApp({save,isSyncing,hasPending,confirm,logout,clear}){
 await save();
 if(isSyncing())throw Error('Aguarde o envio terminar antes de trocar de usuário.');
 if(await hasPending())throw Error('Há envios aguardando. Conecte e envie antes de sair.');
 if(!confirm('Sair e entrar com outro usuário? Seus rascunhos ficam salvos neste aparelho e só aparecem para a mesma conta.'))return false;
 await logout();
 clear();
 return true;
}
