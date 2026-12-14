# Revisão local de Químicos e Costura

A revisão usa o roteador do Portal e a base auditada do pacote. O servidor atende somente na interface `127.0.0.1`, com os painéis de leitura e sem os clientes de banco do Portal.

Execute a partir da raiz do repositório, com o pacote original do SGQ.

```sh
python dev/serve-operational-review.py /caminho/pacote-sgq-quimicos-costura-20261213.zip
```

- **Químicos** em `http://127.0.0.1:8088/producao/quimicos`
- **Costura** em `http://127.0.0.1:8088/producao/costura`

A opção `--port` define outra porta local. Para construir o HTML portátil e executar a conferência no Chromium com Playwright:

```sh
python dev/build-operational-review.py /caminho/pacote-sgq-quimicos-costura-20261213.zip /caminho/Previa_SGQ_Quimicos_Costura.html
python dev/verify-operational-review.py http://127.0.0.1:8088/producao/quimicos
```

## Pacote consolidado de 14/12

O comando de 14/12 mantém Químicos sob o endpoint autenticado e as telas operacionais na aplicação. Para gerar a prévia única, instale ou indique o `esbuild` de desenvolvimento:

```sh
python dev/build-consolidated-sgq-preview.py /caminho/pacote-sgq-quimicos-costura-analises-20261214.zip /caminho/Previa_Integrada_SGQ_20261214.html --esbuild /caminho/esbuild
python dev/verify-consolidated-sgq-preview.py /caminho/Previa_Integrada_SGQ_20261214.html --chromium /caminho/chromium --screenshots /caminho/evidencias
```

Químicos usa o snapshot auditado. As telas de lançamento reutilizam os módulos do Portal com um adaptador local fictício. A prévia não substitui a homologação de Storage com Supabase configurado, da câmera em aparelho real ou das permissões com contas de homologação. A preparação local do snapshot não implanta o endpoint. As migrações novas de pedidos da Facção, fotos privadas e escopo da Costura devem ser aplicadas primeiro em uma base de homologação.
