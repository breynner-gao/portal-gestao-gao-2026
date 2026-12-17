# Novo aceite quando muda a quantidade

Base remota de produção: 44c87c4. Desenvolvimento: dev/codex-sgq. Objetivo: versionar novamente o pedido quando a quantidade da OS muda e disponibilizar os pedidos na visão administrativa, preservando cards, cálculos e demais módulos.

O gatilho transacional registra a quantidade antiga e nova, renova a oferta completa, incrementa a versão e retorna a AGUARDANDO. Uma quantidade igual não cria eventos. O aceite antigo permanece no histórico. Limites de produção, reservas e permissões continuam verificados. A alteração e o novo pedido são atômicos.

O reenvio de ajustes preserva as versões geradas durante a operação e sua idempotência. Pedidos parciais ou enviados continuam disponíveis para novo aceite e no resumo. Versões antigas não podem ser aceitas. O administrador vê o destinatário, versão e histórico; um aceite administrativo exige justificativa e fica explicitamente identificado. A facção continua vendo apenas seus pedidos.

Arquivos: migração faction_quantity_renews_acceptance, módulos de pedidos/portal/fluxo, entradas e versões de cache, testes. Não inclui dados operacionais ou credenciais. A coordenação com a conversa anterior foi tentada, mas a ferramenta não encontrou a conversa; não se presume exclusividade confirmada. O ramo remoto do outro chat permanece sem mudanças funcionais na última consulta.

Validação: testes de aplicação e banco isolado; revalidar na integração de revisão. A migração ainda não está aplicada. Publicação e alteração estrutural do banco aguardam autorização para esta revisão.
