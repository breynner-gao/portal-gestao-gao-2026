# Correção isolada: preservação de formulários

Base: produção c715e8df5f1c7a5529f84d28fa7e605fc4649a68. Nenhuma migração, permissão, tabela ou integração externa alterada.

As rotinas recorrentes de interface passam por uma guarda comum. Formulários abertos ou campos alterados pausam esses callbacks; os controles de cliente/data/turno da entrega/coleta ficam bloqueados durante o preenchimento para evitar contexto divergente. Timers de autenticação e segurança continuam funcionando. Renderizações da entrega, coleta, painel e administração também são protegidas.

Rascunhos de entrega/coleta: armazenamento local no aparelho, separado por hostname, usuário e rota/carga. Validade de 24 horas. Inclui quantidades, recebedor, horário e PNG da assinatura da entrega; arquivos, campos de senha e segredos não são capturados. Recuperação nunca envia o rascunho ao banco automaticamente. Ao salvar o saco ou concluir a entrega/coleta, o respectivo rascunho é removido; erros mantêm o rascunho.

Autenticação: renovação de token não remonta a tela. Recuperação de sessão do mesmo usuário usa o formulário sobreposto à tela preservada. Troca efetiva de usuário exige limpar o contexto; não reutiliza o formulário de outra conta. Segurança por inatividade continua ativa.

Versões: atualizar `portal-release.json` e a meta `gao-release` de `index.html` em cada nova entrega do portal. A consulta a esse marcador não recarrega a página: exibe “Nova versão disponível — atualizar”. O botão avisa sobre alterações não salvas antes da recarga. O aviso nativo de saída usa o texto padrão do navegador, embora o código forneça “Você tem alterações não salvas”.

Homologação visual: branch homolog/fase2-bloco-a-20261228. A branch deste hotfix contém somente a correção, sem o menu da Fase 2 nem a revisão de Resíduos. Commits enviados nesta branch de preparação devem manter `[CF-Pages-Skip]`. Produção somente após aprovação, backup e revisão do diff contra o HEAD atual.

Teste automatizado: LINKEDOM_MODULE deve apontar para linkedom/esm/index.js da instalação de ferramentas de teste. Executar tests/form-preservation.test.mjs e as regressões de entrega, coleta, segurança de sessão e senha. Teste real: manter quantidades e assinatura abertas por pelo menos 300 segundos; publicar apenas uma nova revisão de homologação durante a espera; conferir o aviso sem perda de campos; recarregar por decisão explícita e confirmar a recuperação.
