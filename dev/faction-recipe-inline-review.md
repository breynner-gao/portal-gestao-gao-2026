# Ficha técnica na autorização de envio

## Resultado

Na janela **Autorizar e enviar à facção**, referências sem ficha válida oferecem **Cadastrar ficha técnica** ou **Editar ficha**, conforme o cadastro existente. O editor é o mesmo usado no módulo de tecidos e abre sobre o pedido em preparação.

Ao salvar, os dados são recarregados e a referência é reavaliada. Destinatário, prazo, busca, posição da lista, seleções e quantidades permanecem preenchidos. A referência liberada precisa ser selecionada expressamente; cadastrar a ficha não envia nem acrescenta peças automaticamente ao pedido.

Somente perfis com `textiles.inventory.manage` recebem o atalho. Fichas existentes, inclusive inativas, são reaproveitadas; não há criação automática de cópias. Quando há várias fichas ativas, elas são apresentadas para conferência e podem ser inativadas sem apagar o histórico. A referência continua bloqueada até existir uma única ficha ativa elegível, com consumo positivo e tecido ativo. Os controles do servidor e a revalidação do saldo no envio continuam em vigor.

Nenhuma alteração de esquema, permissão, fornecedor ou preço foi feita. Cards, gráficos, filtros e demais módulos permanecem fora do escopo. O único ajuste em `index.html` é a versão do módulo para atualização do navegador.

## Conferência local

Abra `/dev/faction-recipe-preview.html` por um servidor local na raiz do repositório. A prévia usa o módulo real com banco fictício e bloqueia conexões externas. `?readonly` simula um perfil sem permissão de administrar fichas. Os controles de teste permitem simular uma falha de gravação.

Validação executada em 16/12/2026:

- 284 testes automatizados do projeto aprovados.
- 56 testes dos fluxos de facção e tecidos aprovados após os últimos ajustes.
- Navegador: criação da ficha B sem registro prévio na posição RFID; preservação de destinatário, prazo, busca, seleção A e quantidade 7; envio simulado A=7 e B=3.
- Navegador: cancelamento sem perda do pedido, falha ao gravar preservando os campos, nova tentativa bem-sucedida e atualização do mesmo registro C.
- Navegador: duas fichas ativas mantêm o bloqueio; inativar uma delas libera a referência sem excluir o histórico.
- Navegador: perfil sem permissão de administrar fichas não recebe os botões de cadastro/edição.
- Sintaxe dos módulos e `git diff --check` sem erros.

Produção e banco não foram alterados. O outro chat estava impedido de responder por limite de uso; esta alteração deve ser integrada à branch de revisão com os commits dele antes de qualquer publicação autorizada.
