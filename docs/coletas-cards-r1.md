# Coletas: programação e cards de setor

Base homologação: 08f0cb1ba0bfc3ff48bd2dd23c84e93efad2daa5.
Branch isolada: homolog/coletas-cards-r1. Produção não alterada.

O erro da imagem informa SQL V104 para qualquer falha ao salvar. O índice de seis campos já permite múltiplas janelas. O início noturno informado (17:00) viola a regra homologada de 17:01–22:00. A alteração valida o período antes de gravar e apresenta a causa adequada para sessão, permissão, horário e conflito. Não ajusta horários automaticamente nem afrouxa a validação do banco.

Cada setor vira um botão em formato de card: verde dentro da janela, vermelho após o fim, azul antes da janela ou coleta extra, amarelo para horário pendente. Ícone e texto acompanham as cores. A classificação de coleta iniciada/concluída usa started_at, conforme o SLA existente. Coleta concluída abre consulta sem atualizar registros. Cards mostram janela, sacos e peso; filtros, histórico e ações operacionais foram preservados.

O popup tem corpo rolável, cabeçalho legível, rodapé acessível, foco contido e fechamento por Escape. A pesagem impede duplo clique e peso não positivo; início da coleta usa atualização condicional para não sobrescrever outra sessão.

Verificação: executar `node --test tests/*.test.mjs`. Não há migração de banco nesta revisão. Antes de produção, testar visualmente na homologação autenticada: computador e celular, programação válida/inválida, registrar saco, finalizar e consultar histórico. A prévia local usa exclusivamente dados fictícios e bloqueia conexões externas; não substitui a homologação operacional.

Arquivos: index.html (CSS e versão 108 do módulo), laundry-collection-v97.js, laundry-collection-cards-v1.css e tests/collection-cards.test.mjs.
