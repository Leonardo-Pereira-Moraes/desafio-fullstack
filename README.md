# Grão Certo — loja de cafés especiais

Projeto do desafio técnico **Desenvolvedor Full Stack Júnior**. É uma pequena loja virtual com fluxo completo de compra: o usuário escolhe produtos, informa os dados e o endereço de entrega, inicia um pagamento e acompanha o status do pedido.

> **Sobre o pagamento:** a loja usa o Pix da gateway **Juntos Se Faz em staging** (ambiente de testes, sem dinheiro real). Sem token, ela roda com uma **simulação local identificada**. Veja [Pagamentos](#pagamentos).

## Tecnologias e arquitetura

| Camada | Tecnologia |
| --- | --- |
| Frontend | React 19, Vite, React Router |
| Backend | Node.js 22.13+, Express, Zod (validação), Helmet, CORS, rate limit |
| Banco | SQLite nativo do Node (`node:sqlite`), arquivo local criado automaticamente |
| Documentação | OpenAPI 3 + Swagger UI em `/docs` |
| Testes | `node:test` (runner nativo do Node) |
| CI | GitHub Actions: testes do backend, lint e build do frontend |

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

Separação de responsabilidades: as **rotas** só validam entrada e chamam **serviços**; os serviços contêm as regras; cada **gateway** é um adapter isolado, então URL, token e formatos da Juntos Se Faz ficam em um único arquivo (`gateways/juntos-se-faz.js`).

## Como executar

Requisitos: Node.js 22.13 ou superior.

### Backend

```bash
cd backend
cp .env.example .env      # necessário: a API não inicia sem WEBHOOK_SECRET
npm install
npm start                 # http://localhost:3001  |  docs em http://localhost:3001/docs
```

O banco SQLite (`backend/data/loja.db`) e os produtos de exemplo são criados automaticamente na primeira execução. Não há migrations manuais nem banco externo para configurar. Ao iniciar, a API atualiza o catálogo com a lista de produtos do `db.js`. Para começar do zero, pare a API e apague a pasta `backend/data`.

O `.env.example` já vem com `PAYMENT_GATEWAY=mock`, então o projeto roda sem token. Para usar a gateway, veja [Usar a Juntos Se Faz](#usar-a-juntos-se-faz).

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

São 27 testes, que não usam internet nem token (a gateway é substituída por uma falsa). Cobrem:

- pedido: total calculado no servidor e validação dos dados e do endereço;
- pagamento: aprovação, recusa, cancelamento, nova tentativa, idempotência e duas decisões simultâneas;
- gateway: conversão de valores e status, token inválido, limite de requisições, demora e resposta inesperada;
- webhook: assinatura inválida, valor divergente e evento repetido;
- configuração: a API não inicia sem os segredos obrigatórios.

## Variáveis de ambiente (`backend/.env.example`)

| Variável | Descrição |
| --- | --- |
| `PORT` | Porta da API (padrão 3001) |
| `DB_FILE` | Caminho do arquivo SQLite |
| `FRONTEND_URL` | Origem permitida no CORS e base da URL do checkout simulado |
| `PAYMENT_GATEWAY` | `mock` (padrão, simulação local) ou `juntos-se-faz` (staging) |
| `WEBHOOK_SECRET` | **Obrigatória.** Segredo HMAC usado para assinar e verificar webhooks. A API não inicia sem ela e recusa o valor de exemplo com `NODE_ENV=production` |
| `GATEWAY_API_KEY` | Token de staging da Juntos Se Faz. Obrigatório com `PAYMENT_GATEWAY=juntos-se-faz`; usado só no backend |
| `GATEWAY_BASE_URL` | Endereço da API da Juntos Se Faz |

Nenhum segredo vai para o navegador nem para o repositório (`.env` está no `.gitignore`).

## Fluxo da aplicação

1. **Loja:** lista os produtos (`GET /api/products`) e monta o carrinho (guardado no `localStorage`).
2. **Checkout:** pede os dados e o endereço de entrega, valida no cliente e no servidor e cria o pedido (`POST /api/orders`). O **total é sempre calculado no servidor**, com os preços do banco.
3. **Pagamento:** `POST /api/orders/:id/payments` faz o backend criar o Pix na gateway e guardar o código.
4. **Tela do Pix:** a página `/pagamento/:id` mostra o código copia e cola. Como ele não pode ser pago, três botões simulam o resultado: aprovar, recusar ou cancelar.
5. **Resultado:** o backend pede o resultado à gateway e só depois atualiza o pagamento e o pedido, na mesma transação.
6. **Status do pedido:** a página `/pedido/:id` mostra o estado atual e permite tentar de novo após recusa, cancelamento ou falha.

### Interface

- Barra de etapas (Carrinho → Pagamento → Confirmação) durante a compra.
- Aviso ao adicionar um produto e ao chegar no limite de 10 unidades.
- Erros mostrados em cada campo do formulário, com foco no primeiro que precisa de correção.
- Resultado do pagamento em destaque na página do pedido.
- Layout adaptado para celular e computador, com navegação por teclado e textos para leitores de tela.

### Estados

- Pedido: `PENDING_PAYMENT` → `PAID` | `FAILED` | `CANCELLED` (`FAILED` e `CANCELLED` voltam para `PENDING_PAYMENT` em uma nova tentativa).
- Pagamento: `PENDING` → `APPROVED` | `DECLINED` | `CANCELLED` | `ERROR` (a gateway falhou ao criar o pagamento). Um pagamento finalizado **nunca é reaberto**: a nova tentativa cria outro.

## Pagamentos

**Gateway escolhida: Juntos Se Faz, ambiente staging** ([documentação](https://www.juntosefaz.com.br/gateway/docs)).

O navegador nunca fala com a gateway: ele chama a nossa API, e só ela tem o token.

| Etapa | Chamada na gateway |
| --- | --- |
| Criar o Pix | `POST /payments` |
| Simular o resultado | `POST /payments/:id/approve`, `/decline` ou `/cancel` |

### O staging não guarda estado

Segundo a documentação, a consulta `GET /payments/:id` só devolve o ID informado, e as ações não verificam o estado anterior: daria para aprovar um pagamento já cancelado. Por isso, **o banco da aplicação é a fonte da verdade**:

- só um pagamento `PENDING` pode mudar de estado; se chegarem dois resultados juntos, vale o primeiro e o outro recebe 409;
- se a gateway não responder, o pagamento continua pendente e nada é aprovado;
- um pedido pago não aceita novo pagamento, e um pedido pendente não aceita dois ao mesmo tempo;
- o header `Idempotency-Key` devolve o mesmo pagamento em vez de criar outro.

A rota `/api/sandbox/payments/:id/decision` faz o papel do banco do cliente e só existe com a gateway de testes. Em produção ela não existiria: a confirmação viria da própria gateway.

### Usar a Juntos Se Faz

1. Crie uma conta em <https://www.juntosefaz.com.br/gateway/conta?tab=cadastro> e ative o acesso.
2. No `backend/.env`, defina `PAYMENT_GATEWAY=juntos-se-faz` e coloque o token em `GATEWAY_API_KEY`.
3. Reinicie a API. Ela deve mostrar `(gateway: juntos-se-faz)`.

**Custo:** a ativação do acesso de staging cobra um pagamento único de R$ 8,90 via Pix.

### Simulação local (mock)

Com `PAYMENT_GATEWAY=mock`, a loja usa uma simulação própria, identificada na tela como "Ambiente de simulação". Ela existe para que qualquer pessoa rode o projeto sem conta, token ou custo.

Nela, o resultado passa pelo mesmo código que atende `POST /api/webhooks/payments`: assinatura HMAC-SHA256 do corpo bruto, conferência do valor e descarte de eventos repetidos. A integração com a Juntos Se Faz não usa webhook, porque não encontrei na documentação o formato das notificações nem a forma de validar a assinatura.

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
| POST | `/api/sandbox/payments/:id/decision` | Simula o resultado na gateway (só com `juntos-se-faz`) |
| POST | `/api/webhooks/payments` | Recebe eventos assinados (usado pela simulação) |

Exemplo:

```bash
curl -X POST http://localhost:3001/api/orders \
  -H 'Content-Type: application/json' \
  -d '{"customer":{"name":"Maria Silva","email":"maria@email.com","phone":"(64) 99999-0000"},
       "address":{"zip":"01001-000","street":"Praça da Sé","number":"100","neighborhood":"Sé","city":"São Paulo","state":"SP"},
       "items":[{"productId":"cafe-bourbon-250","quantity":2}]}'
```

```json
{
  "id": "6f1c…",
  "status": "PENDING_PAYMENT",
  "totalCents": 8580,
  "customer": { "name": "Maria Silva", "email": "ma***@email.com" },
  "shipping": { "city": "São Paulo", "state": "SP" },
  "items": [{ "productId": "cafe-bourbon-250", "name": "Bourbon Amarelo 250g", "unitPriceCents": 4290, "quantity": 2 }],
  "payment": null
}
```

Iniciar o pagamento (`POST /api/orders/:id/payments`) devolve:

```json
{
  "id": "93e6…",
  "orderId": "6f1c…",
  "status": "PENDING",
  "gateway": "juntos-se-faz",
  "amountCents": 8580,
  "checkoutUrl": "http://localhost:5173/pagamento/93e6…",
  "pixCode": "SIMULATED_PIX_NOT_PAYABLE_payments_…"
}
```

Erros seguem o formato `{ "error": "mensagem", "details": [{ "field": "...", "message": "..." }] }` com códigos 400 (validação), 401 (assinatura), 404, 409 (conflito de estado), 500 e 502 (falha no gateway).

## Segurança e decisões

- Validação de entrada com Zod, limite de tamanho de corpo, rate limit, Helmet e CORS restrito.
- Ao consultar um pedido, o e-mail é mascarado e do endereço só aparecem cidade e estado (o identificador do pedido é um UUID aleatório).
- Valores monetários em centavos (inteiros), sem ponto flutuante.
- Nenhum dado do cliente é enviado à gateway: só o valor e o ID do pagamento.
- SQLite para o projeto rodar sem instalar nada. Com mais acessos simultâneos, o próximo passo seria PostgreSQL.
- Escopo pequeno de propósito: sem login, sem Docker e sem deploy.

## Uso de inteligência artificial

**Ferramenta:** Claude (Anthropic), em conversa, em todas as etapas do projeto.

**Onde foi usado:**
- Planejamento do escopo, da arquitetura e dos estados de pedido e pagamento.
- Escrita da maior parte do código do backend, do frontend e dos testes, e deste README.
- Revisão do código, que encontrou erros corrigidos depois (checkout com total antigo, pedido travado quando a gateway falhava e segredo padrão no código).

**Como foi validado:** testei cada mudança na minha máquina antes de commitar. Rodei os testes automatizados e fiz no navegador, com a gateway real de staging, uma compra recusada, uma cancelada e uma aprovada. O GitHub Actions repete os testes, o lint e o build a cada pull request.

### Minha participação

Usei a IA para escrever código mais rápido. As decisões, os testes e a responsabilidade pelo que foi entregue são meus.

**Decisões que tomei**

| Decisão | Motivo |
| --- | --- |
| Integrar a gateway real, mesmo pagando a ativação | Uma simulação sozinha não mostraria a integração funcionando de verdade |
| Manter SQLite em vez de PostgreSQL com Docker | O Docker não roda na minha máquina hoje, e eu não quis entregar algo que não pude testar |
| Pedir o endereço completo no checkout, em vez de só mudar o texto para "retirada na loja" | A loja promete entrega, então o pedido precisa ter para onde ser enviado |
| Melhorar a interface antes de entregar | O topo estava sem vida e o carrinho não mostrava as fotos dos produtos |
| Commits pequenos, uma branch por etapa | Cada mudança pode ser entendida, testada e revertida sozinha |

**Problemas que encontrei testando**

| Problema | Resultado |
| --- | --- |
| O projeto não instalava no Windows com Node 26, porque o `better-sqlite3` precisava ser compilado | Troca pelo SQLite nativo do Node: a instalação não depende mais de compilador |
| Com a API desligada, a loja mostrava só "Erro inesperado" | Alterei o `api.js` para explicar o que aconteceu e orientar a tentar de novo |
| A página do pedido mostrava o status técnico, em inglês | Alterei o `Order.jsx` para mostrar a forma de pagamento em português |

**Como testei a gateway**

Primeiro chamei a API pelo terminal, sem a interface, para confirmar a criação do Pix e a aprovação. Depois repeti pelo navegador, no mesmo pedido: recusei, tentei de novo, cancelei, tentei de novo e aprovei. Só fiz o commit depois de ver funcionando.

**O que considero mais importante no projeto**

O banco guardar o status do pagamento. Se alguém cancelar o pedido 111 e depois mandar aprovar, a gateway de testes aceita, porque não lembra do cancelamento. Sem esse status salvo, a loja entregaria um pedido que já tinha sido cancelado.

## Links hospedados

Não há frontend nem API hospedados; o projeto roda localmente conforme as instruções acima.
