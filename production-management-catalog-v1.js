globalThis.GAOProductionCatalog = Object.freeze({
  "reports": [
    {
      "id": "R01",
      "audience": "Supervisão",
      "title": "Passagem de turno e produção do dia",
      "question": "O que entrou, saiu e ficou parado?",
      "period": "Dia e turno; comparar com turno anterior e agenda prevista.",
      "measures": "Volume por etapa na mesma unidade; fila inicial + entradas − saídas ± ajustes = fila final; bloqueios, idade, responsável e prazo.",
      "detail": "Evento → comanda/carga/lote → evidência.",
      "gate": "Requer eventos por etapa e escala de turno; movimentos em peças não se somam a kg.",
      "readiness": "Parcial: tarefas e movimentos existem; lavagem/acabamento precisam de vínculos integrados."
    },
    {
      "id": "R02",
      "audience": "Diretoria",
      "title": "Boletim executivo de resultado e exceções",
      "question": "Estamos dentro da meta e o que exige decisão?",
      "period": "Semana ISO fechada e mês acumulado, sempre com cobertura.",
      "measures": "Custo químico ponderado vs 10 centavos/kg triado; atendimento elegível; relave; saldo de OS e estoque bloqueado; cinco maiores desvios.",
      "detail": "Mesmo contexto no relatório de origem, sem navegar por cadastros.",
      "gate": "Não comparar períodos/calendários diferentes; dados ausentes aparecem Não apurado.",
      "readiness": "Parcial: há números auditados, mas faltam conciliações de calendário/unidade e cobertura."
    },
    {
      "id": "R03",
      "audience": "Controladoria",
      "title": "Ponte de custo: padrão, esperado e medido",
      "question": "O desvio veio de preço, dose, carga ou mistura de receitas?",
      "period": "Semana/mês; unidade, equipamento e receita.",
      "measures": "Σ(ml/kg × kg × R$/L ÷ 1.000) como custo esperado; consumo medido por produto × preço da vigência; custo/kg CRM ponderado e cobertura.",
      "detail": "Produto → preço/vigência → receita → carga → origem do consumo.",
      "gate": "Não atribuir desvio de dosagem a uma receita sem medição correspondente; efeito não identificável permanece residual.",
      "readiness": "Parcial: fórmulas/cargas preparadas; preço histórico e vínculo de consumo por carga precisam validação."
    },
    {
      "id": "R04",
      "audience": "Controladoria",
      "title": "Custo completo e resultado por centro/cliente",
      "question": "Onde há margem e qual é o custo integral por kg?",
      "period": "Competência mensal, com fechamento e versão.",
      "measures": "Químicos, mão de obra, água/energia, manutenção, logística, depreciação e receita; centros e critérios de rateio aprovados; margem somente com receita conciliada.",
      "detail": "Conta → documento → centro → critério de rateio.",
      "gate": "Receita e demais custos não foram auditados; não chamar custo químico de custo total. Não ratear cliente sem vínculo/regra aprovada.",
      "readiness": "Não apurado: depende das fontes contábeis/operacionais adicionais."
    },
    {
      "id": "R05",
      "audience": "Diretoria",
      "title": "Capacidade, produtividade e gargalos",
      "question": "Onde a fila cresce e o que limita a entrega?",
      "period": "Turno/dia/semana por etapa e equipamento.",
      "measures": "Entrada, saída boa, fila, tempo aguardando, tempo em execução, paradas e cobertura. Capacidade teórica/prática e eficiência somente se cadastradas e medidas.",
      "detail": "Etapa → máquina/equipe → evento → motivo.",
      "gate": "OEE exige disponibilidade, desempenho e qualidade medidos; não calcular com kg semanais isolados.",
      "readiness": "Parcial: volumes e filas em alguns módulos; tempos/capacidade de toda a lavanderia não validados."
    },
    {
      "id": "R06",
      "audience": "Diretoria",
      "title": "Atendimento e SLA por cliente",
      "question": "O cliente recebeu o combinado, no prazo e completo?",
      "period": "Dia/semana/mês por cliente/unidade/setor/tipo de serviço.",
      "measures": "Planejado vs executado por item; pontualidade elegível; faltas; reclamações; visitas SEM_ROUPA separadas. Duração somente com cronologia válida.",
      "detail": "Serviço → programação → entrega/coleta → itens/evidência.",
      "gate": "364/587 encerradas têm fim anterior ao início na amostra histórica completa consultada; validar antes de usar duração. Históricos sem captura não provam falha física.",
      "readiness": "Parcial: dados de entrega/coleta existem; elegibilidade, tempos e atualização precisam conciliação."
    },
    {
      "id": "R07",
      "audience": "Diretoria",
      "title": "Não qualidade: relave, perdas e recorrência",
      "question": "Quanto retrabalho ocorreu e qual causa merece ação?",
      "period": "Semana/mês por cliente, processo, receita e motivo quando identificado.",
      "measures": "Relave/triado comparáveis; peças descartadas distintas de chip; NC recorrentes; custo incremental apenas quando medido/criterioso.",
      "detail": "Grupo de comandas → pesagem → causa → ação e resultado.",
      "gate": "Não inventar motivo dos 92,60% sem classificação; não duplicar peças entre serviços ou pesar relave e sem uso como o mesmo evento.",
      "readiness": "Parcial: volumes e tratativas existem; classificação e custo incremental incompletos."
    },
    {
      "id": "R08",
      "audience": "Controladoria",
      "title": "Enxoval: demanda, disponibilidade e capital",
      "question": "Comprar, produzir ou recuperar?",
      "period": "Posição na data + movimentos posteriores ao inventário; horizonte da demanda.",
      "measures": "Útil, bloqueado, reservado, em processo e em trânsito; demanda líquida; saldo valorizado e sem preço; reposição e recuperação.",
      "detail": "SKU → cliente/local → lote/inventário → movimento/preço.",
      "gate": "Inventários de datas diferentes exigem ponte; 11 lotes sem preço não equivalem a estoque sem valor.",
      "readiness": "Parcial: quantidades e demandas existem; custo e atualização física precisam conciliação."
    },
    {
      "id": "R09",
      "audience": "Diretoria",
      "title": "Confecção e facção: prazo, rendimento e peça aceita",
      "question": "Qual lote está atrasado e quanto custa entregar uma peça boa?",
      "period": "Posição por lote/OS e fluxo por semana/mês de entrega.",
      "measures": "4.836 pedidas = 3.178 fora da costura + 500 em costura + 1.158 aceitas no retrato; rendimento m/peça; rejeição; prazo; custo por peça aceita.",
      "detail": "OS → corte → lote → aceite/documento.",
      "gate": "Sem prazo não é atraso calculável; recebimento parcial não zera a OS. Custo unitário precisa custo e peças do mesmo lote.",
      "readiness": "Parcial: saldos de amostra fecham; lote de 500 sem previsão e custeio/rendimento a completar."
    },
    {
      "id": "R10",
      "audience": "Controladoria",
      "title": "Compras e caixa: compromisso até pagamento",
      "question": "Quanto será necessário pagar e qual compra cabe no orçamento?",
      "period": "Compra por emissão; consumo por competência; caixa por vencimento; posição de obrigações.",
      "measures": "Teto, comprometido, recebido/NF, previsto operacional, parcelas, baixas e sem vencimento, sem adição indevida.",
      "detail": "Pedido → NF/recebimento → parcela → baixa conciliada.",
      "gate": "R$ 274.947,57 sem vencimento inclui previsões de produção; não é todo dívida vencida.",
      "readiness": "Parcial: valores e memórias existem; prazos/baixas e conciliação externa incompletos."
    },
    {
      "id": "R11",
      "audience": "Supervisão",
      "title": "Costura: fila, serviços e recuperação",
      "question": "O que a bancada entrega e o que deve vir primeiro?",
      "period": "Turno/dia/semana por serviço e lote; operador somente no escopo autorizado.",
      "measures": "Fila, serviços, peças únicas identificadas, pontos, materiais, retrabalho e tempo válido. Custo/serviço só com tempo/custo-hora aprovado.",
      "detail": "Lote/peça → serviço → execução → material/destino.",
      "gate": "84 lançamentos atuais: um com lote e 18 com cliente. Não somar atividades como peças únicas ou julgar eficiência por participação nos pontos.",
      "readiness": "Parcial: quantidade/atividade disponíveis; lote, tempo e custo incompletos."
    },
    {
      "id": "R12",
      "audience": "Diretoria",
      "title": "Confiabilidade, qualidade e fechamento",
      "question": "Qual resultado pode ser tratado como validado?",
      "period": "Fechamento semanal/mensal e data da extração por fonte.",
      "measures": "KPI sem fonte, cobertura de ponto 19/21, análises sem critério, importações rejeitadas, dados desatualizados e conciliações abertas.",
      "detail": "Fonte → regra → versão → evidência de aprovação.",
      "gate": "Nenhum número provisório vira validado apenas porque ganhou um gráfico; RH individual com acesso restrito.",
      "readiness": "Parcial: verificações existem; fluxo formal de fechamento a implantar."
    }
  ],
  "processes": [
    {
      "id": "P01",
      "area": "Central de Produção",
      "role": "Operação / Supervisão",
      "screen": "Trocar a entrada por Hoje na Produção; atalhos Minha fila, Bloqueios e Passagem de turno. Manter os módulos especializados acessíveis.",
      "fields": "Somente o resultado da execução ou a exceção.",
      "guard": "Não misturar tarefas históricas sem dono com a fila de hoje. Um evento de origem gera uma única tarefa ativa por etapa."
    },
    {
      "id": "P02",
      "area": "Recepção, triagem e lavagem",
      "role": "Triagem / Lavagem",
      "screen": "Posto por etapa: Ler comanda/carga → conferir peso, máquina e receita → registrar execução/exceção. Fluxo futuro: recepção → triagem → lavagem → acabamento → expedição.",
      "fields": "Peso somente se a origem não fornecer ou se houver repesagem justificada; motivo de relave/parada quando ocorrer.",
      "guard": "Não iniciar ciclo pelo SGQ nem alterar dosador nesta proposta. Não inventar dados de acabamento, expedição ou capacidade; integrações devem ser verificadas antes de automatizar."
    },
    {
      "id": "P03",
      "area": "Movimentações Mercado ↔ Depósito",
      "role": "Depósito",
      "screen": "Fila com produto, sentido, origem, saldo e uma ação Registrar movimento. Entregas parciais permanecem no mesmo cartão até zerar.",
      "fields": "Quantidade movimentada e justificativa se houver divergência; leitura de código quando disponível.",
      "guard": "Conferir versão/saldo antes de confirmar; chave única por ação e reenvio sem novo movimento; manter os quatro eventos legítimos."
    },
    {
      "id": "P04",
      "area": "Recepção de peças e NF",
      "role": "Recepção de enxoval",
      "screen": "Uma recepção por documento com pedido, itens, quantidade esperada/recebida, diferença e próxima etapa. Priorizar XML; revisão dos campos extraídos de PDF.",
      "fields": "Quantidade física, item não reconhecido e diferença com evidência.",
      "guard": "Não aceitar texto OCR como cadastro definitivo; impedir mesma chave/linha recebida duas vezes, preservando recebimentos parciais legítimos."
    },
    {
      "id": "P05",
      "area": "Inspeção, quarentena e rejeição",
      "role": "Qualidade / Enxoval",
      "screen": "Fila de parecer com lote/NF, quantidade, estado físico, ficha vigente, evidência e destino. Separar Aguardando inspeção, Em quarentena, Rejeitado e Liberado.",
      "fields": "Parecer, defeito, destino e evidência conforme procedimento; prazo/responsável definidos na distribuição.",
      "guard": "Não liberar 720 peças rejeitadas ao tratar a quarentena. Mudança exige permissão, motivo e histórico; quantidades rejeitadas/bloqueadas não entram no disponível."
    },
    {
      "id": "P06",
      "area": "RFID, destino e descarte",
      "role": "RFID / Enxoval",
      "screen": "Um cartão por peça/lote com destino e confirmação local/externa. Falha de integração permanece numa fila técnica, sem pedir novo cadastro ao operador.",
      "fields": "Leitura da tag, motivo de substituição/descarte e evidência quando exigida.",
      "guard": "Não baixar patrimônio por falha de chip. Reenvio usa a mesma identidade; liberação externa depende de retorno confirmado."
    },
    {
      "id": "P07",
      "area": "Costura: reparos e serviços",
      "role": "Costura",
      "screen": "Minha bancada: ler lote/peça → escolher serviço favorito → informar quantidade ou exceção → concluir. Cliente e tipo de peça vêm da origem.",
      "fields": "Serviço/quantidade realmente executados; material adicional e motivo de retrabalho quando houver.",
      "guard": "Não reatribuir histórico por aproximação de nome nem contar serviços como peças únicas. Tempo automático depende de eventos reais; não converter pontos em horas ou custo sem regra aprovada."
    },
    {
      "id": "P08",
      "area": "Confecção: provisão, corte, facção e aceite",
      "role": "Corte / Facção / Recepção",
      "screen": "Fila por lote com etapa atual e um botão correspondente: Reservar, Registrar corte, Confirmar envio, Registrar entrega parcial ou Conferir aceite.",
      "fields": "Metros efetivamente consumidos/sobra, peças produzidas, aceitas/rejeitadas e exceções; prazo acordado.",
      "guard": "Não somar quantidade aberta com suas etapas; consumo por corte real, rendimento com base comparável; aceite só após conferência e vínculo documental."
    },
    {
      "id": "P09",
      "area": "Rouparia: entrega",
      "role": "Entregador / Rouparia",
      "screen": "Cartão Cliente / unidade / setor / horário / itens. Abrir a rota já traz programação; iniciar e concluir capturam eventos sem repetir cadastro.",
      "fields": "Quantidades realmente entregues e divergência; recebimento conforme o procedimento existente.",
      "guard": "Não clicar em Iniciar durante auditoria, pois pode criar evento. Registros antigos devem manter origem e correção versionada. Concluir precisa validar horário, sem atribuir culpa ao usuário por possível importação/fuso."
    },
    {
      "id": "P10",
      "area": "Rouparia: coleta e pesagem",
      "role": "Coletador / Pesagem",
      "screen": "Mesma agenda de serviço, com Registrar coleta, Sem roupa ou Impedimento justificado; pesagem mantém sacos vinculados à visita.",
      "fields": "Resultado da visita, número do saco e peso se não integrado; motivo/evidência da exceção.",
      "guard": "SEM_ROUPA é visita concluída com resultado próprio; não zerar automaticamente o atendimento nem duplicar visita ao sincronizar."
    },
    {
      "id": "P11",
      "area": "Solicitações, forrações e extras",
      "role": "Cliente / Rouparia / Supervisão",
      "screen": "Uma ação Solicitar serviço com tipo e contexto; fila única por prazo e prioridade; detalhe específico aparece conforme o tipo.",
      "fields": "Tipo, quantidade/necessidade, data requerida e observação/evidência.",
      "guard": "Prazo contratual prevalece; demanda extra não altera programação fixa sem permissão; não declarar módulo completo sem validar o formulário e a execução."
    },
    {
      "id": "P12",
      "area": "Qualidade: rotina, ocorrência e plano",
      "role": "Qualidade / Supervisão",
      "screen": "Minha rotina do turno, com responsável e prioridade; uma tarefa pode gerar ocorrência e ação já vinculadas à mesma origem. Passagem de turno registra o saldo e o impedimento.",
      "fields": "Resultado, evidência quando necessária, motivo de não execução e ação corretiva.",
      "guard": "Não gerar rotinas antigas nem concluir 77 tarefas em massa. Reconciliar fonte legado/tabela e classificar histórica, cancelada, pendente real ou já executada com prova."
    },
    {
      "id": "P13",
      "area": "Análises químicas",
      "role": "Coleta técnica / Qualidade",
      "screen": "Roteiro de amostragem: escolher ponto conhecido → medições → evidências → revisão. Análise passa a acompanhar lote/carga/etapa quando a origem existir.",
      "fields": "Valor efetivamente medido e condição da amostra; revisão por responsável técnico.",
      "guard": "Não inventar limite; não transformar alerta em laudo. Separar medição, avaliação por critério e revisão técnica."
    },
    {
      "id": "P14",
      "area": "Químicos, relave e resíduos",
      "role": "Lavagem / Qualidade / Controladoria",
      "screen": "Carga/receita com dose e custo automáticos; exceções separadas de execução; relave ligado ao evento original; resíduos ligados à coleta/MTR.",
      "fields": "Apenas ajuste justificado, motivo do relave, dados de pesagem/MTR não integrados e evidências necessárias.",
      "guard": "Fórmula esperada não vira consumo medido; meta geral 10 centavos/kg triado; pesos e calendários conciliados; não somar importações repetidas."
    },
    {
      "id": "P15",
      "area": "Compras, estoques e financeiro",
      "role": "Compras / Almoxarifado / Controladoria",
      "screen": "Pedido → recebimento → inspeção → NF/parcelas → baixa; cada área confirma sua etapa, reaproveitando a origem.",
      "fields": "Conferência física, divergência comercial e baixa conciliada; aprovação conforme alçada existente.",
      "guard": "Não pagar, comprar ou ampliar alçada por causa da nova tela. Previsão, compromisso, obrigação e pagamento não são somados como despesa."
    },
    {
      "id": "P16",
      "area": "Pessoas, cadastros, importações e acesso",
      "role": "RH / Administração / Dados",
      "screen": "Centrais de exceções de cadastro, importação e integração; visão de pessoas restrita. Interface mostra somente ações autorizadas por perfil.",
      "fields": "Correção da exceção com motivo e evidência; escala/jornada aprovada pelo RH.",
      "guard": "Não ampliar acesso; manter trilha e origem; integração indisponível mostra dado desatualizado/pendente, nunca substitui silenciosamente por zero."
    }
  ]
});
