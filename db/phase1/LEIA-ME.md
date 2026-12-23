# Fase 1 — candidato de produção

Estado: preparação local. Não executar em produção nem publicar sem autorização para o commit final.

Base de produção: `60bc25153d106644a455572e9b59131cc18c54d8`. Comportamento homologado: `65f1c509af27289310fac00a220be51c058dda09`. Não substituir produção por uma cópia dos dados de homologação.

## Conteúdo

- Onze colunas em seis tabelas; dez gatilhos com nomes definitivos. Validação de janela/turno, permissão Administrador ou Logística/Rouparia, auditoria com usuário e antes/depois, propagação das pendências e prevenção de nova entrega duplicada.
- Marcação de 22 programações de entrega e 63 de coleta como Horário pendente. Sem completar nem alterar seus horários. Coletas continuam na fila com a etiqueta; os indicadores temporais excluem pendências.
- Oito semanas ISO S44–S51: normalização de CRM e de 16 pesos de equipamentos de toneladas para kg na gravação; custo/kg recalculado, sem alterar custos totais nem dosagens. Origem/unidade preservadas. Conversão não repetível.
- S45 LEGACY desativada pela função de exclusão lógica, com motivo aprovado e histórico. S45 ISO preservada. S49 continua sinalizada para conferência; nenhum consumo ou quantidade anômala é inventado/corrigido. S17–S43 mantêm o calendário antigo; não há reagrupamento.
- Histórico migrado para arquivo privado no banco e servido por RPC autenticada. Retirados o JSON público antigo e o segundo substituidor de histórico. Quatro cards usam as fontes e o período de Químicos/Relave. Telas e consultas operacionais só iniciam após validar a sessão.
- Rouparia: contador de pendências, fim real da janela, título responsivo e consultas paralelas com itens carregados quando necessários. Preservados cards, filtros, gráficos e demais módulos.
- Rotina automática com a mesma função pública e a mesma agenda a cada minuto. Fuso São Paulo, geração por turno, trava contra concorrência, sem conclusão fictícia e sem encerrar atendimento em curso ou horário pendente. A restrição de status passa a aceitar `NAO_ENTREGUE`, valor já usado pela rotina anterior, mas rejeitado pela tabela anterior.
- Não há faixa, botão de geração manual, usuários de teste, domínio de login de testes ou bloqueio de e-mail/integrações nesta versão. O login curto real continua na função de login de produção.

## Arquivos e dados privados

Os SQL deste diretório são templates, sem lista de clientes, IDs operacionais ou cópia do banco. A entrada preenchida, fotografias, PDFs, consultas e resultados dos ensaios ficam fora do repositório público. `scripts/build-phase1-sql.mjs` só gera um arquivo privado: não conecta nem executa SQL. Não colocar a saída preenchida dentro do projeto publicado.

O renderizador seleciona o identificador físico do banco e os esquemas. Em modo ensaio usa somente `sgq_f1_test_app`/`sgq_f1_test_private` na homologação. O manifesto de revisão de produção permanece com `execution_authorized=false` e as três verificações de backup falsas.

## Antes da execução autorizada

1. Reconferir o HEAD remoto e a autorização para o commit exato. Se houver atualização de outra pessoa, conciliar e reapresentar o candidato. Não fazer force-push nem substituir arquivos por um ZIP antigo.
2. Reconferir os 85 IDs/horários, oito semanas, 16 pesos, S45 e função/agendamento atuais. Os scripts recusam divergência nos campos que pretendem alterar. Preservar lançamentos novos. Arquivos e usuários da produção não são copiados da homologação.
3. Fazer backup completo atual da produção: estrutura, dados, funções, permissões, configuração necessária e todos os arquivos do Storage. Guardar fora do Git; conferir contagens, tamanho/integridade dos arquivos e testar restauração em destino separado, sem envios externos. O ensaio deste pacote NÃO substitui esse backup real. Não avançar se faltar ferramenta/acesso ou se o serviço exigir custo ainda não autorizado.
4. Registrar no manifesto privado as evidências do backup, da conferência dos arquivos e do teste de restauração. Só então habilitar as três verificações e a autorização de execução. O script não realiza nem certifica o backup sozinho.
5. Reservar janela operacional com a equipe. Preferir fora dos turnos de maior movimento; estimar 10–15 minutos para aplicação e conferência, com possível bloqueio breve por transação. Medir o tempo efetivo no corte; não prometer indisponibilidade zero. Não desligar ou recriar a tarefa automática de produção.
6. Aplicar a migração transacional e publicar somente a revisão autorizada. Se a transação falhar, ela deve voltar inteira; não continuar com conversão parcial. Publicar apenas os arquivos do portal, sem SQL preenchido ou backup.
7. Conferir login admin e operacional, cards/períodos, histórico, Programação, etiquetas/filas e cron. Conferir em produção o comportamento nos próximos ciclos reais; o ensaio não envia entregas, e-mails ou integrações reais.

## Reversão

`REVERTER-FASE1.sql` exige o mesmo `run_id` e autorização própria em produção. Usa o diário privado de antes/depois. Restaura somente os campos atingidos e as funções/permissões anteriores, remove os gatilhos novos e preserva novos lançamentos e auditoria. Se algum campo, função, gatilho ou permissão alvo mudou depois da aplicação, para antes de restaurar e pede conciliação; não sobrescreve a edição.

As colunas, arquivo privado de histórico, papel novo e diário permanecem como estruturas aditivas sem exclusão de dados. A compatibilidade `NAO_ENTREGUE` permanece se houver novos registros usando o status; caso contrário, a restrição anterior é restaurada. Não é uma restauração cega de todo o banco. Repor também o portal anterior de forma coordenada, mantendo o backup completo como recurso de recuperação excepcional.

## Validação executada

- 326 testes do portal passaram, incluindo autenticação, cards, filas, calendário, custos, Costura, compras, resíduos e regras do pacote.
- Ensaio SQL na homologação em 20 tabelas clonadas em esquemas privados, sem configurar API, tarefas ou integrações. Cópia de estrutura com índices/checks; não é um ensaio de notificações ou execução nos equipamentos.
- Conferidos 22+63 pendências sem mudança de relógio, oito CRM e 16 pesos convertidos, totais preservados, exclusão lógica auditada, conversão única e bloqueio anônimo.
- Testados limites de turno, fim obrigatório/maior, Administrador/Logística, Gestor negado, auditoria e propagação das pendências.
- Rotina testada antes e depois da abertura dos turnos, no fuso correto, no fim real, com atendimento aberto e horário pendente. Duas chamadas simultâneas produziram 31 rotas, sem grupos duplicados novos.
- Reversão testada com conflito (recusou atomicamente) e sem conflito: restaurou campos/funções/permissões e preservou 31 rotas novas, uma edição operacional e a auditoria. Não foi feita restauração completa da produção.
- Dados e arquivos da homologação pública tiveram as mesmas contagens/assinaturas antes e depois dos ensaios. Produção foi somente consultada: 85 janelas e oito semanas não mudaram desde a conferência, rotina ativa a cada minuto, nenhum usuário de teste ou coluna de release em produção.
