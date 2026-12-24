# Publicação de Coletas homologadas

Autorização expressa do usuário para publicar a revisão 31e0194, com backup antes. Base produção: 2c2beb03ad3b2830a8e92951fd6cd69e7415855e. Revisão homologada: 31e01947c3ced81bb2dbd571823cf1e2a73dca75, incluindo cards 813d061. Integração limitada ao módulo Coletas, seu CSS, chamadas de cache, testes e este registro. A conexão utiliza o Supabase já cadastrado em produção; sem faixa, botão manual, contas de teste ou bloqueios de integração da homologação.

## Backup antes da publicação

Snapshot consistente das três tabelas do fluxo (programações, coletas e pesagens), protegido por AES-256-GCM e verificado por decifragem e comparação integral; contagens e SHA-256 registrados no manifesto local. Cópia ZIP integral do código atual com SHA-256. Dados, chave e arquivos ficam fora deste repositório público. Nenhuma migração, alteração de horários, pesos, status ou exclusão de histórico faz parte desta publicação.

## Validação e reversão

Testes automatizados do fluxo, condições de concorrência e isolamento da conexão, mais regressões do portal. Após publicar: conferir arquivos contra o commit, cards, bloqueio e aviso ao mudar cliente/data/período; para testar salvamento, reenviar uma única janela existente sem modificar seus valores e confirmar que o mesmo ID continua único. Não criar pesagens de teste em produção.

Se for preciso reverter, abrir uma revisão que reverta exclusivamente o merge desta publicação (`git revert -m 1 <merge-da-publicação>`), verificar o diff e publicar após autorização. Isso preserva commits posteriores e todos os lançamentos. Como não há migração, não restaurar tabelas do backup por cima dos dados em operação. O backup permite recuperação pontual se posteriormente necessária, com conferência e auditoria.
