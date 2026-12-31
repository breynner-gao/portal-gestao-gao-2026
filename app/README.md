# GAO no Campo — produção

Versão aprovada na homologação em 454429f, integrada sobre a produção 8bcc95d. App em /app/, mesmo login e banco do portal. Nenhuma conta de teste é copiada. Os profissionais do piloto UNIMED precisam de vínculo/atribuição antes de receber tarefas.

Preserva rascunhos por conta, assinatura, fila offline, UUID idempotente e horário do fato. Saída no topo, bloqueada com envios pendentes. Atualizações exigem clique. O envio é tentado enquanto aberto e ao reabrir; o sistema pode suspender aplicativos fechados.

As migrações são aditivas; não alteram a rotina existente das 23:59 nem fazem parte do pacote Fase 2. Scripts de teste não devem gerar contas fictícias na produção. Evidências privadas e teste físico de modo avião descritos no relatório externo.
