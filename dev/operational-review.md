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
