# Envio à facção: seleção, quantidades e confirmação

Revisão posterior à publicação `dc88b89`, solicitada pelo usuário nas marcações da tela de autorização.

- **Selecionar todas as prontas** marca todas as referências aptas. Com busca preenchida, o botão indica e seleciona somente as prontas da busca. A seleção anterior permanece visível; **Limpar seleção** desmarca todas sem descartar as quantidades editadas. Pendências não são liberadas pela seleção em lote.
- **Enviar (pç)** pode ser editado antes de marcar o item. Editar seleciona a referência; aumentar acima da sugestão do Mapa é permitido, com indicação do acréscimo na linha e no total. Mantidos os limites existentes do servidor: 100 referências por pedido e 100.000 peças inteiras por referência.
- **E-mail de acesso da facção** identifica a conta ativa que receberá o pedido no Portal. O texto explica que esse campo não dispara notificação por e-mail. Não foi acrescentado serviço de e-mail.
- **Pedido enviado com sucesso!** aparece após confirmação do servidor, com protocolo/número, quantidade de referências, peças confirmadas, destinatário, prazo e situação de aceite. Há botões **Concluído** e **Acompanhar pedido**. A falha de atualização do Mapa não transforma um envio confirmado em falha.
- O bloqueio durante a gravação e a chave de repetição permanecem. Se a resposta for perdida, a nova tentativa com os mesmos dados reutiliza o pedido e mostra **Pedido já confirmado**, sem duplicá-lo.

Sem alterações de banco ou permissões. A verificação somente leitura do RPC confirmou que o limite pela sugestão existia somente na interface. Validação mantém ficha ativa, organização, posição e conferência das ordens abertas no servidor.

Prévia isolada: `/dev/faction-recipe-preview.html`. Dados e gravações fictícios; conexões de dados externas bloqueadas. Controles de teste simulam falha no envio e resposta perdida após registro.

Conferências no navegador: seleção em lote preservando pendências, seleção pela busca, alteração de 12 para 330 peças, marcação automática ao editar, quantidade acima de 100.000 bloqueada, confirmação com 2 referências/350 peças e recuperação de resposta perdida sem segundo registro.

Esta revisão está preparada para conferência e não integra a publicação anterior.
