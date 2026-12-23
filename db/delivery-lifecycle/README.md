# Entregas R3 — versão de produção

Correção aprovada pelo usuário na homologação: atraso mantém a rota aberta; somente pendentes encerram às 23:59 em São Paulo; atendimento iniciado continua aberto. Não entregue manual exige motivo. Encerramentos e manutenção ficam auditados.

O gráfico usa a programação vinculada por ID/data. Assinatura exige traço no quadro, é gravada em signature_data e é validada na conclusão pelo banco. As observações operacionais são preservadas.

Aplicação ordenada: 01-lifecycle, 02-sync, 04-protect-closed-items, 05-signature, 06-migrate-signatures e 07-reopen-batch. Estes arquivos substituem a rotina de encerramento antecipado do artefato histórico db/phase1/ROTINA-AUTOMATICA.sql; não reaplicar a versão antiga.

06 e 07 são rotinas privadas de manutenção, sem acesso por anon/authenticated/service_role. Os dados/IDs do lote não estão neste repositório. A migração de assinaturas recebe explicitamente as datas protegidas; só limpa uma observação exclusiva de assinatura depois de conferir a imagem no campo correto. Dados mistos, imagens divergentes ou inválidas não são apagados. A reabertura exige 18 snapshots explícitos ainda correspondentes, preserva programação/itens e não alcança as datas protegidas.

Validação: 333 testes locais na versão de produção; regras das 23:59/conclusão/auditoria testadas nas funções reais de homologação; recuperação/limpeza testada com observação exclusiva e mista, dados protegidos e rollback; reabertura ensaiada com 18 registros descartáveis e 18 auditorias, bloqueando repetição.

Não inclui faixa, conta, endpoint, botão manual ou bloqueio de integração de homologação. Agenda original da produção é preservada.

Reversão segura: suspender somente o job de Entregas, preservando os dados e auditorias já produzidos. Não reativar a versão que fecha na janela, não sobrescrever entregas realizadas depois do corte e não restaurar o banco inteiro sobre novos lançamentos. Cópia de segurança, instrução de retorno e dados da passagem são artefatos privados fora deste repositório.
