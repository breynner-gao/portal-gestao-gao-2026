# Encerramento de entregas — homologação primeiro

Base: `65f1c509af27289310fac00a220be51c058dda09`, branch independente `homolog/encerramento-entregas-r1`.
Produção consultada em `343178d0e9608100d394ad48226d2a6b14e84e2a`; esta branch não autoriza publicação em produção.

## Comportamento

- Fim da janela: mostra Atrasada; mantém a rota aberta e a conclusão normal.
- Às 23:59 em America/Sao_Paulo: somente PENDENTE muda para NAO_REALIZADA, inclusive timing_pending. Motivo: `Encerrada automaticamente - sem lançamento`.
- EM_ATENDIMENTO permanece aberta. Datas anteriores à data da execução não são encerradas nem reconstruídas pela rotina.
- Não entregue manual: motivo obrigatório, usuário do login e horário gravados; permissões e escopo existentes continuam valendo.
- Encerramentos aparecem no histórico do turno. Não realizada / Não entregue não são contados como entrega realizada.
- Uma tela desatualizada não reabre rota encerrada nem modifica suas quantidades. Reabertura exige manutenção administrativa específica e auditável.

## Banco

Ordem: 01-lifecycle.sql, 02-sync-homolog.sql, 03-manual-homolog.sql, 04-protect-closed-items.sql, 05-signature.sql.
02 e 03 são adaptadores exclusivos da homologação: preservam o botão manual e a verificação administrativa desse ambiente. Não copiar para produção sem revisão/teste dos adaptadores definitivos.
Nenhum cron, webhook, e-mail ou integração externa é criado/ativado.
Nenhum preenchimento de horários ou correção de datas históricas faz parte destes arquivos.
O encerramento automático registra executor de sistema, motivo, instante e situação anterior/nova; não inventa usuário humano nem completed_at.
Reparos de dados são separados destes arquivos de estrutura e não incluem IDs operacionais neste repositório.

## Verificação executada

`node --test tests/*.test.mjs`: 328 testes aprovados.
`TESTE-TRANSACIONAL.sql`: executado nas funções reais de homologação, com rollback dos dados de teste.
Cobertura: após janela, conclusão tardia, 23:58:59, 23:59, pendente sem horário, atendimento em andamento, razão vazia, usuário/escopo, atualização concorrente, auditoria, reabertura bloqueada, proteção das quantidades, idempotência, proteção das datas históricas e permissões das funções.
Verificações críticas de segurança, desempenho e saúde do projeto: nenhuma ocorrência crítica antes/depois.

O portal mantém faixa AMBIENTE DE HOMOLOGAÇÃO e o bloqueio de integrações/automações externas. Nova autorização após teste do usuário é obrigatória antes de qualquer produção.

## Ajuste R3 — turno do realizado e assinatura

O realizado pertence ao turno da programação vinculada por `schedule_id` e data; não à primeira programação do setor nem ao horário em que foi finalizado. Teste cobre um mesmo setor com manhã e tarde, com conclusão da tarde após a janela.

A assinatura era persistida na observação, sem preencher `signature_data`. Novas conclusões gravam a imagem no campo dedicado; a observação mantém os demais dados da entrega. O quadro exige traço visível, e a finalização sem assinatura é bloqueada na tela e no banco. Um simples clique no quadro não conta como assinatura.

O caso de teste foi recuperado na homologação a partir da imagem original já persistida; sem alterar horário ou situação. Não se faz atualização em massa das assinaturas históricas. A auditoria da assinatura guarda presença/origem, sem copiar a imagem para `audit_events`.
