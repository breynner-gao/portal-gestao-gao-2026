# GAO no Campo — publicação autorizada

Origem aprovada na homologação: 454429fa96b2219c940c499d1ae86ee083818692.
Base de produção: 8bcc95da24d473471c82635cbf9129a2d411833f.

Publica o app em /app/, com o banco e o login atuais da produção. Inclui a gestão adicional em Rouparia › Cadastros e a consulta privada de fotos em Ocorrências. Mantém os demais arquivos de produção; não integra o menu, as contas ou as mudanças da Fase 2.

O app contém entrega com assinatura, coleta por saco, rascunho por conta, fila offline idempotente, hora do fato e botão Sair / trocar usuário. A troca é bloqueada com envios pendentes. O sistema operacional pode suspender aplicativos fechados; o envio é tentado ao reconectar com o app aberto e ao reabrir.

Banco: oito tabelas novas com RLS, funções privadas com validação de papel/proprietário, três RPCs públicas invoker, quatro políticas restritivas adicionais, dois gatilhos de materialização e bucket privado campo-evidence. A rotina automática existente e o fechamento às 23:59 não são substituídos. Nenhuma senha, conta ou tarefa de teste é copiada. A configuração dos profissionais do piloto continua pendente dos nomes/vínculos reais.

Compatibilidade com a produção: a vigência das programações é consultada como campo opcional do registro, evitando depender da coluna effective_from da Fase 2. Ajuste aplicado e verificado primeiro na homologação. Migração completa compilada e acesso da gestão testado em transação revertida na produção, antes da aplicação definitiva.

Validação: 45 testes de regressão e 2 testes completos com DOM/IndexedDB e falha de rede simulados. Testes SQL na homologação terminam com ROLLBACK. O toque físico, a instalação e o modo avião exigem teste no aparelho; não foram apresentados como realizados por automação.

Backup lógico privado fora do repositório: dados das 181 tabelas, 169.548 linhas, catálogo do banco e ZIP da versão anterior, com proteção e verificação de integridade. Não é uma cópia física do serviço Supabase. Os arquivos binários preexistentes no Storage não são alterados por esta publicação. Reversão operacional em db/campo/REVERTER.sql preserva dados novos; não restaurar cegamente o backup sobre lançamentos posteriores.
