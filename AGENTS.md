# Trabalho coordenado no Portal SGQ

Autorizacao do usuario em 16/12/2026: dois chats podem preparar melhorias pelo GitHub; publicar somente apos autorizacao expressa para a revisao apresentada.

## Repositorio e branches
- Repositorio: breynner-gao/portal-gestao-gao-2026.
- Producao: portal-sgq. Nunca fazer push, merge ou rebase publicado nessa branch sem autorizacao expressa do usuario para os commits finais.
- Base inicial conferida: 60b6f6d52f0e395bf38b3d8599d14a668a74be3a. main nao representa a versao atual do portal.
- Este chat Codex: dev/codex-sgq.
- Outro chat Portal GAO: dev/chatgpt-portal-sgq (conversa 6b042d84-ed04-83e9-9da3-1091e51df144).
- Cada chat usa sua propria copia local ou worktree e faz commits apenas em sua branch. Nao trocar a branch da pasta do outro chat.

## Sem sobrescrever trabalho
1. Antes de cada tarefa, consultar o estado remoto, registrar branch, commit-base, objetivo e arquivos envolvidos no relatorio da tarefa.
2. Antes de editar arquivo compartilhado, avisar o outro chat e combinar quem o altera primeiro. Evitar edicoes concorrentes em index.html, navegacao, estilos gerais, permissao e banco.
3. Nao usar force-push, reset destrutivo, substituir pastas por ZIP antigo, descartar diferencas do outro chat ou resolver conflitos escolhendo um lado inteiro.
4. Revisar o diff completo. Integrar as duas melhorias numa branch de revisao separada, preservando os commits de origem e resolvendo conflitos por trecho. Nao mesclar direto em producao.
5. Abrir PR para portal-sgq somente com resumo, fontes, testes realmente feitos e pendencias. Nao ativar auto-merge. Revalidar contra o HEAD atual antes de solicitar aprovacao final.

## Nenhuma publicacao automatica de desenvolvimento
- Cloudflare Pages esta conectado ao GitHub; portal-sgq publica producao automaticamente e outras branches podem gerar previas publicas.
- Enquanto nao houver autorizacao para publicar, TODO commit enviado nas branches de trabalho deve comecar com [CF-Pages-Skip]. Exemplo: [CF-Pages-Skip] docs: coordena os dois chats.
- O marcador e documentado em https://developers.cloudflare.com/pages/configuration/git-integration/github-integration/ . Conferir o commit de topo e a ausencia de implantacao apos cada envio. Nao disparar redeploy, hooks ou upload direto ao Cloudflare.
- Nunca remover o marcador numa branch enviada, publicar previa ou integrar em producao sem autorizacao especifica. Se a omissao da implantacao nao puder ser garantida, manter o trabalho local e explicar o bloqueio.
- Cloudflare deve ser usado para consulta neste fluxo. Nao alterar suas configuracoes, criar tokens ou ampliar acessos sem necessidade autorizada.

## Preservar o que foi aprovado
- Manter layouts, fotos autorizadas, cards, alinhamento, filtros ISO e demais filtros, graficos e detalhes das telas existentes.
- Quimicos: Tunel/Extratoras/Total/Triagem; custo por receita, por lavagem e centavos/kg; carga selecionada com peso automatico; meta geral R$0,10/kg TRIADO CRM. Distinguir pesos registrados e nominais e custos reais, estimados e simulados. Nao duplicar fontes.
- Analises no desenho: enxague inicial, lavagem, alvejamento inicio/meio/fim, enxague final e acabamento/neutralizacao; alcalinidade LIVRE e O2 LIVRE em ppm, pH sem unidade; foto SOMENTE do pH final da roupa. Uma sessao por carga; conclusao da coleta separada de parecer tecnico. Nao inventar agua, teor ativo, ppm residual ou referencia de pH.
- Preservar Costura e lancamento simples, historico dos operadores, Faccao/Mapa de Necessidade, Residuos e demais melhorias integradas. Nao reintroduzir menus duplicados ou restaurar demonstracao sobre aplicacao real.

## Banco e validacao
- Supabase do portal: fquzuxdqvhecijjuxbmg. Preparar migracoes versionadas sem aplicar em producao enquanto nao autorizado. Evitar numeracao duplicada entre chats; revisar em conjunto alteracoes nas mesmas tabelas, RPCs, RLS ou Storage.
- Nunca inserir credenciais, dados pessoais de auditoria ou fotos operacionais neste repositorio publico.
- Testar em ambiente isolado os fluxos afetados. Registrar falhas da base separadamente das novas; nao afirmar que testes passaram sem executa-los.
- Antes de publicar, mostrar ao usuario o resultado integrado e os commits exatos, confirmar a autorizacao atual, conferir novamente o remoto e so entao seguir com a integracao autorizada. Autorizacoes antigas de publicacao nao valem automaticamente para novas melhorias.

## Estado inicial
Este commit acrescenta apenas este acordo. Nenhum arquivo funcional ou dado operacional foi alterado. O outro chat ainda precisa confirmar que adotou sua branch; ate la nao presumir coordenacao concluida.
