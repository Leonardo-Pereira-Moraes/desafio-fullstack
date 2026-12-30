# Grão Certo — loja de cafés especiais

Projeto do desafio técnico **Desenvolvedor Full Stack Júnior**. É uma pequena loja virtual com fluxo completo de compra: o usuário escolhe produtos, preenche os dados, inicia um pagamento e acompanha o status do pedido.

> **Aviso importante sobre o pagamento:** o gateway usado é uma **simulação (mock)** feita por mim, não um sandbox real. Veja a seção [Pagamentos](#pagamentos) para o motivo e para o ponto de extensão que permite trocar por um gateway real.

## Tecnologias e arquitetura

| Camada | Tecnologia |
| --- | --- |
| Frontend | React 19, Vite, React Router |
| Backend | Node.js 22.13+, Express, Zod (validação), Helmet, CORS, rate limit |
| Banco | SQLite nativo do Node (`node:sqlite`), arquivo local criado automaticamente |
| Documentação | OpenAPI 3 + Swagger UI em `/docs` |
| Testes | `node:test` (runner nativo do Node) |

```
frontend/            SPA React (páginas, carrinho, cliente da API)
backend/
  src/
    routes/          rotas HTTP (finas, só traduzem HTTP <-> serviços)
    services/        regras de negócio (pedidos, pagamentos, webhook)
    gateways/        camada de integração com o provedor de pagamento
    db.js            schema SQLite e seed de produtos
    validation.js    schemas Zod
    openapi.js       especificação da API
  test/              testes de integração da API
```

Separação de responsabilidades: as **rotas** só validam entrada e chamam **serviços**; os serviços contêm as regras; o **gateway** é uma interface isolada (`createPayment`) que pode ser trocada sem alterar o resto.

## Como executar

Requisitos: Node.js 22.13 ou superior.

### Backend

```bash
cd backend
cp .env.example .env      # necessário: a API não inicia sem WEBHOOK_SECRET
npm install
npm start                 # http://localhost:3001  |  docs em http://localhost:3001/docs
```

O banco SQLite (`backend/data/loja.db`) e os produtos de exemplo são criados automaticamente na primeira execução. Não há migrations manuais nem banco externo para configurar.

### Frontend

```bash
cd frontend
npm install
npm run dev               # http://localhost:5173
```

Em desenvolvimento o Vite encaminha `/api` para `http://localhost:3001`. Em produção, defina `VITE_API_URL` (ver `frontend/.env.example`).

### Testes

```bash
cd backend
npm test
```

Cobrem: cálculo de total no servidor, validação, fluxo completo (pedido → pagamento → webhook → pago), pagamento recusado e nova tentativa, cancelamento, idempotência, assinatura inválida, valor divergente, webhook duplicado, falha do gateway, configuração sem segredo e tentativa de reabrir pagamento já finalizado.

## Variáveis de ambiente (`backend/.env.example`)

| Variável | Descrição |
| --- | --- |
| `PORT` | Porta da API (padrão 3001) |
| `DB_FILE` | Caminho do arquivo SQLite |
| `FRONTEND_URL` | Origem permitida no CORS e base da URL do checkout simulado |
| `PUBLIC_API_URL` | URL pública da API |
| `PAYMENT_GATEWAY` | `mock` (padrão). Ponto de extensão para um gateway real |
| `WEBHOOK_SECRET` | **Obrigatória.** Segredo HMAC usado para assinar e verificar webhooks. A API não inicia sem ela e recusa o valor de exemplo com `NODE_ENV=production` |
| `GATEWAY_API_KEY`, `GATEWAY_BASE_URL` | Reservadas para um gateway real; ficam apenas no backend |

Nenhum segredo vai para o navegador nem para o repositório (`.env` está no `.gitignore`).

## Fluxo da aplicação

1. **Loja:** lista os produtos (`GET /api/products`) e monta o carrinho (guardado no `localStorage`).
2. **Checkout:** formulário com validação no cliente e no servidor. Cria o pedido (`POST /api/orders`). O **preço e o total são sempre calculados no servidor** com base no banco, nunca no que o cliente envia.
3. **Pagamento:** `POST /api/orders/:id/payments` cria o pagamento e devolve a URL de checkout do gateway.
4. **Checkout do gateway (simulado):** o usuário escolhe aprovar, recusar ou cancelar.
5. **Webhook:** o resultado chega ao backend por `POST /api/webhooks/payments`, assinado com HMAC-SHA256.
6. **Status do pedido:** a página `/pedido/:id` mostra aguardando, aprovado, recusado ou cancelado, atualizando sozinha enquanto estiver aguardando. Pedidos recusados ou cancelados podem tentar pagar de novo.

### Estados

- Pedido: `PENDING_PAYMENT` → `PAID` | `FAILED` | `CANCELLED` (e de `FAILED`/`CANCELLED` volta para `PENDING_PAYMENT` em uma nova tentativa).
- Pagamento: `PENDING` → `APPROVED` | `DECLINED` | `CANCELLED` | `ERROR` (o gateway não respondeu ao criar o pagamento; o pedido vai para `FAILED` e aceita nova tentativa). Um pagamento finalizado **nunca é reaberto**.

## Pagamentos

**Gateway escolhido: simulação (mock) identificada.** Eu não tinha credenciais de sandbox da JuntosSeFaz nem da Pagsmile durante o desenvolvimento. Conforme o enunciado, implementei uma simulação claramente identificada: a tela `/mock-gateway/:paymentId` exibe o aviso "Ambiente de simulação", **não coleta dados de cartão** e **não faz nenhuma cobrança**.

Mesmo sendo simulado, o fluxo segue as mesmas regras de segurança de um gateway real:

- A criação do pagamento acontece **no backend**; nenhuma credencial vai para o navegador.
- O resultado só altera o pedido via **webhook com assinatura HMAC-SHA256** do corpo bruto, comparada com `timingSafeEqual`.
- **Idempotência de webhook:** cada `event_id` é processado uma única vez (tabela `webhook_events`).
- O **valor** do evento precisa bater com o valor do pagamento.
- Só transita de `PENDING` para um estado final; eventos tardios ou repetidos são ignorados.
- **Idempotência na criação:** o header `Idempotency-Key` devolve o mesmo pagamento em vez de criar outro.
- Não existem dois pagamentos em andamento para o mesmo pedido, e um pedido pago não aceita novo pagamento.

**Para integrar um gateway real:** criar um adapter em `backend/src/gateways/` com o método `createPayment({ paymentId, orderId, amountCents, customer })` retornando `{ gatewayReference, checkoutUrl }`, registrá-lo em `gateways/index.js` e configurar `PAYMENT_GATEWAY`, `GATEWAY_API_KEY` e `GATEWAY_BASE_URL`. O webhook do provedor deve ser mapeado para o formato de `POST /api/webhooks/payments`. Nenhum outro arquivo precisa mudar.

Custos: nenhum. Não houve cobrança de nenhum provedor.

## Documentação da API

Swagger UI: `http://localhost:3001/docs` (JSON em `/openapi.json`).

Principais endpoints:

| Método | Rota | Descrição |
| --- | --- | --- |
| GET | `/api/products` | Lista produtos |
| POST | `/api/orders` | Cria pedido |
| GET | `/api/orders/:id` | Consulta pedido e último pagamento |
| POST | `/api/orders/:id/payments` | Inicia pagamento (aceita `Idempotency-Key`) |
| GET | `/api/payments/:id` | Consulta pagamento |
| POST | `/api/webhooks/payments` | Recebe eventos do gateway (assinado) |

Exemplo:

```bash
curl -X POST http://localhost:3001/api/orders \
  -H 'Content-Type: application/json' \
  -d '{"customer":{"name":"Maria Silva","email":"maria@email.com","phone":"(64) 99999-0000"},
       "items":[{"productId":"cafe-bourbon-250","quantity":2}]}'
```

```json
{
  "id": "6f1c…",
  "status": "PENDING_PAYMENT",
  "totalCents": 8580,
  "customer": { "name": "Maria Silva", "email": "ma***@email.com" },
  "items": [{ "productId": "cafe-bourbon-250", "name": "Bourbon Amarelo 250g", "unitPriceCents": 4290, "quantity": 2 }],
  "payment": null
}
```

Erros seguem o formato `{ "error": "mensagem", "details": [{ "field": "...", "message": "..." }] }` com códigos 400 (validação), 401 (assinatura), 404, 409 (conflito de estado), 500 e 502 (falha no gateway).

## Segurança e decisões

- Validação de entrada com Zod, limite de tamanho de corpo, rate limit, Helmet e CORS restrito.
- O e-mail é mascarado ao consultar um pedido (o identificador do pedido é um UUID aleatório).
- Valores monetários em centavos (inteiros), sem ponto flutuante.
- Foi mantido o escopo pequeno de propósito: sem autenticação de usuários, sem Docker e sem deploy. Seriam os próximos passos.

## Uso de inteligência artificial

**Ferramenta:** Claude (Anthropic), usado como assistente de programação em conversa, em todas as etapas do projeto.

**Onde foi usado:**
- Planejamento do escopo e da arquitetura (separação rotas/serviços/gateway, estados de pedido e pagamento).
- Escrita do backend (API, schema SQLite, serviço de pedidos e de pagamentos, webhook assinado, OpenAPI), do frontend (páginas, carrinho, formulário, CSS) e dos testes automatizados.
- Escrita deste README.

**Como foi validado:** os testes automatizados do backend passam (`npm test`); o frontend compila (`npm run build`); o fluxo completo (loja → carrinho → validação → pagamento recusado → nova tentativa → aprovado) foi executado de ponta a ponta em navegador real (Chrome headless) durante o desenvolvimento.

**Revisão pelo candidato:** _(Leonardo: complete esta parte com o que você mesmo leu, executou e entendeu. Seja específico e verdadeiro, pois isso pode ser perguntado em entrevista.)_

## Links hospedados

Não há frontend nem API hospedados; o projeto roda localmente conforme as instruções acima.
