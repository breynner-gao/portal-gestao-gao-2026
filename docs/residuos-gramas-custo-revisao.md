# Resíduos: gramas e valor por kg de roupa

Base remota conferida: portal-sgq 47531ea9bc035fb92bef661fcfff952d4327baa0.
Outra branch remota: dev/chatgpt-portal-sgq 4a7876744408ae248bf085199150ae2f75ad4132.
Branch isolada: fix/codex-residuos-gkg-rkg.

Escopo: waste-audit-chart-v1.mjs, versões de cache nos três consumidores e testes. Sem alterações no banco, equipamentos, fontes ou pagamentos.

- Mantém kg, %, barras, linha de custo, meta, filtros e detalhamento existentes.
- Adiciona unidade g/kg nas barras: peso do resíduo / peso da roupa triada CRM do mesmo período × 1000. Os dois pesos internos estão na mesma escala centesimal, que se cancela.
- Tabela visível: período, coletoras g/kg, lixo GAO g/kg, custo R$/kg e cobertura. Coletoras e lixo GAO são comparações alternativas, nunca somadas.
- Mantém o cálculo financeiro e a meta existentes; o valor R$/kg é apenas outra apresentação do mesmo custo em centavos/kg.
- Sem denominador válido, exibe ausência de base; períodos e bases incompletos permanecem sinalizados.
- Não confunde o indicador geral com o indicador hospitalar, que exige identificação validada por setor.

Publicação desta correção autorizada pelo usuário após apresentação local e 27 testes aprovados. HEAD remoto reconferido, sem mudanças em produção ou na branch do outro chat. Tentativa de aviso ao outro chat indisponível por falta de acesso à conversa; a branch remota do outro chat contém apenas o acordo de coordenação. Nenhuma cópia dele é alterada. Atualizada a cadeia de versões de cache em index.html, waste-audit-v1.js e waste-audit-panel-v1.mjs.

Validação anterior à publicação: 311 testes unitários aprovados; teste DOM com Linkedom 0.18.12 confirmou as três unidades, tabela com g/kg e R$/kg, comparação por coletora, seleção mensal, semanal ISO, diária e clique de detalhamento. O navegador interno continua indisponível por CreateProcessWithLogonW failed: 3; a validação DOM não representa uma sessão visual autenticada em produção.
