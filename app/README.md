# GAO no Campo — piloto de homologação

App em `/app/`, com shell próprio para celular. Não substitui as telas de gestão. Base da branch: homolog/fase2-bloco-a-20261228 em aa6d66e. Produção não é destino desta branch.

## Implantação isolada

`config.js`, `campo-portal.mjs` e os scripts de autenticação desta branch apontam exclusivamente para o Supabase de homologação. O topo amarelo identifica o ambiente. Banco: SQL versionado em `db/campo`; scripts possuem verificação do identificador do banco isolado. Não aplicar em produção sem nova revisão, backup e autorização. Nenhuma tarefa automática, webhook, envio de e-mail ou integração externa é habilitada por este app.

Novas tabelas: operadores, atribuições por programação, tarefas vinculadas às rotas existentes, catálogos, envios idempotentes, revisão de conflitos, estoque no setor e metadados de fotos. Não altera as regras de fechamento das 23:59 nem apaga o histórico. Programações têm um responsável; novos registros de entrega/coleta gerados pela rotina existente materializam suas tarefas. Na homologação a geração automática continua desligada: usar o botão de geração já existente para os próximos dias.

## Celular

Abrir `/app/` na URL desta prévia, entrar com o mesmo login do portal e tocar **Instalar na tela inicial**. Primeiro acesso precisa de internet. iPhone: Compartilhar → Adicionar à Tela de Início. O botão do navegador depende de HTTPS e do suporte do aparelho.

Logins de teste: `homolog.campo.entrega1`, `homolog.campo.entrega2`, `homolog.campo.coleta1` (domínio `@homolog.gao.test`). Contas criadas sem senha e sem e-mail enviado. O responsável pode definir pelo painel Supabase → Authentication → Users → selecionar o usuário → Update user / Password; não usar recuperação por e-mail nesse domínio de teste. Não compartilhar a senha na conversa. Se a interface não oferecer a edição, usar a administração local já aprovada com o responsável presente, sem ativar e-mails.

Em Rouparia › Cadastros, seção **GAO no Campo**, a gestão altera motivos, tipos de ocorrência e atribuições. Em Rouparia › Ocorrências os envios usam `quality_occurrences` como os registros existentes. A seção adicional permite consultar fotos privadas por URL assinada curta.

## Internet e rascunho

IndexedDB por usuário/tarefa; assinatura e fotos ficam no aparelho até o envio. Campos são salvos individualmente; finalizar cria a fila e retira o rascunho numa transação. Sem recarga automática; mudanças no worker só ativam por clique. Cache API guarda apenas o shell, nunca respostas de Supabase ou dados operacionais.

Envio ao reconectar com o app aberto e ao reabrir/voltar ao app; o sistema operacional pode suspender páginas fechadas, portanto não há promessa de envio com o app encerrado. O acesso offline exige validação online nas últimas 24 horas e cache do dia. Sair exige esvaziar a fila; não limpar os dados do navegador antes de enviar. O localStorage contém a sessão usada pelo mesmo login do portal, nunca a senha. Tokens são renovados sem reconstruir a tela.

Cada envio possui UUID, conteúdo imutável, hora do fato e hora do recebimento. O servidor verifica propriedade, papel ativo, data, tipo, quantidades, assinatura, catálogo e fotos; a mesma operação retorna o resultado anterior. Um conflito com fechamento/revisão/alteração posterior preserva o envio em `campo_reviews` sem modificar a rota. O gestor revisa os casos antes de decidir novo lançamento; não há sobrescrita automática. Fotografias em bucket privado com acesso por tarefa/usuário e gestão autorizada.

## Validação

`node --test tests/campo.test.mjs` para cálculos, fila, validação, escopo e instalação. Executar também as regressões de sessão, entrega e coleta. `db/campo/TESTAR.sql` verifica transacionalmente gravação, assinatura obrigatória, idempotência, estoque, conflito, propriedade, ocorrência e coleta; tudo termina com ROLLBACK. As contagens reais e a conferência visual ficam no relatório externo ao repositório.

Logo: texto branco provisório porque não foi anexado arquivo de marca nesta solicitação. Substituir pela imagem transparente fornecida pelo responsável, mantendo 34 px. Fonte Inter auto-hospedada, licença incluída.

## Troca de usuário e regressão offline

O topo de Meu dia identifica o profissional e oferece **Sair / trocar usuário**. Rascunhos são preservados por conta; envios locais pendentes ou em andamento bloqueiam a saída. A sessão encerrada é apenas a deste aparelho (scope local). A abertura de tarefa bloqueia redesenho concorrente da lista.

Testes adicionais: `node --test tests/campo-exit.test.mjs`; para testes completos do formulário, instalar happy-dom@21.0.4 e fake-indexeddb@6.2.9 em pasta temporária, definir CAMPO_TEST_MODULES para essa pasta node_modules e executar `node --experimental-vm-modules --test --test-force-exit tests/campo-flow.test.mjs`. Usam dados fictícios, IndexedDB simulado e indisponibilidade de rede simulada, sem acessar Supabase. O teste físico de toque/instalação/modo avião exige o aparelho.
