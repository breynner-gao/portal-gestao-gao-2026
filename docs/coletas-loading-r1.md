# Coletas: bloqueio enquanto os filtros carregam

Autorizado pelo usuário exclusivamente na homologação. Base remota conferida: homolog/fase1-base 51644d38c3d362ec0459c7b42efa54d82a5a935b. Produção permanece 2c2beb03ad3b2830a8e92951fd6cd69e7415855e. Branch de trabalho: homolog/coletas-loading-r1.

Ao trocar cliente, data ou período, os cards ficam imediatamente desabilitados e inertes; a tela informa que está carregando a seleção. O histórico antigo fica oculto. Coleta extra e programação também aguardam a consulta terminar. Os filtros continuam disponíveis para nova escolha.

Cada consulta guarda os próprios filtros e uma versão. Apenas a resposta mais recente atualiza cards, pesos, histórico e programação, em conjunto. Respostas antigas não liberam a tela nem substituem os dados atuais. A sincronização de rotas usa a data capturada e interrompe o fluxo ultrapassado antes de criar rotas. Falha mantém o bloqueio e oferece “Tentar novamente”. A abertura do lançamento tem uma guarda adicional contra acionamento pelo teclado ou por referência antiga.

Sem migração ou alteração de lançamentos. Mantidos cores, popups, cards, histórico, filtros e cálculos. Arquivos: laundry-collection-v97.js, laundry-collection-cards-v1.css, index.html (versões 109/2) e tests/collection-loading.test.mjs.

Validação automatizada: 343 testes passaram. Os sete novos casos verificam bloqueio imediato, última seleção, falha antiga, recuperação de rede, resposta de pesagem antiga, data da sincronização e ativação de formulário bloqueada. Conferir também na prévia autenticada antes de liberar produção.
