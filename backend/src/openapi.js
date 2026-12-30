const err = (description) => ({
  description,
  content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
});
const json = (schema) => ({ 'application/json': { schema } });
const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const idParam = (name = 'id') => ({ name, in: 'path', required: true, schema: { type: 'string' } });

export const openapi = {
  openapi: '3.0.3',
  info: {
    title: 'API da Loja de Cafés',
    version: '1.0.0',
    description:
      'API da loja Grão Certo. O pagamento usa o Pix da **Juntos Se Faz** (staging) ou uma **simulação local**, conforme `PAYMENT_GATEWAY`. Nos dois casos, não há cobrança real.',
  },
  paths: {
    '/api/products': {
      get: {
        tags: ['Produtos'],
        summary: 'Lista os produtos',
        responses: { 200: { description: 'Lista de produtos', content: json({ type: 'array', items: ref('Product') }) } },
      },
    },
    '/api/products/{id}': {
      get: {
        tags: ['Produtos'],
        summary: 'Detalha um produto',
        parameters: [idParam()],
        responses: { 200: { description: 'Produto', content: json(ref('Product')) }, 404: err('Produto não encontrado') },
      },
    },
    '/api/orders': {
      post: {
        tags: ['Pedidos'],
        summary: 'Cria um pedido (o total é calculado no servidor)',
        requestBody: { required: true, content: json(ref('CreateOrder')) },
        responses: { 201: { description: 'Pedido criado', content: json(ref('Order')) }, 400: err('Dados inválidos') },
      },
    },
    '/api/orders/{id}': {
      get: {
        tags: ['Pedidos'],
        summary: 'Consulta um pedido e seu último pagamento',
        parameters: [idParam()],
        responses: { 200: { description: 'Pedido', content: json(ref('Order')) }, 404: err('Pedido não encontrado') },
      },
    },
    '/api/orders/{id}/payments': {
      post: {
        tags: ['Pagamentos'],
        summary: 'Inicia o pagamento de um pedido',
        description:
          'Aceita o header `Idempotency-Key`: repetir a mesma chave devolve o mesmo pagamento (200) sem criar outro.',
        parameters: [idParam(), { name: 'Idempotency-Key', in: 'header', required: false, schema: { type: 'string' } }],
        responses: {
          201: { description: 'Pagamento criado', content: json(ref('Payment')) },
          200: { description: 'Pagamento já existente (idempotência)', content: json(ref('Payment')) },
          404: err('Pedido não encontrado'),
          409: err('Pedido já pago ou pagamento em andamento'),
          502: err('Falha no gateway; pode tentar novamente'),
        },
      },
    },
    '/api/payments/{id}': {
      get: {
        tags: ['Pagamentos'],
        summary: 'Consulta um pagamento',
        parameters: [idParam()],
        responses: { 200: { description: 'Pagamento', content: json(ref('Payment')) }, 404: err('Pagamento não encontrado') },
      },
    },
    '/api/webhooks/payments': {
      post: {
        tags: ['Pagamentos'],
        summary: 'Recebe notificações do gateway',
        description:
          'O header `x-signature` deve conter o HMAC-SHA256 (hex) do corpo bruto, com o `WEBHOOK_SECRET`. Eventos repetidos (mesmo `event_id`) são ignorados e o valor precisa bater com o do pagamento.',
        parameters: [{ name: 'x-signature', in: 'header', required: true, schema: { type: 'string' } }],
        requestBody: { required: true, content: json(ref('WebhookEvent')) },
        responses: {
          200: { description: 'Evento recebido' },
          400: err('Evento inválido'),
          401: err('Assinatura inválida'),
          404: err('Pagamento não encontrado'),
        },
      },
    },
    '/api/sandbox/payments/{id}/decision': {
      post: {
        tags: ['Ambiente de testes'],
        summary: '[SANDBOX] Pede à gateway de testes para aprovar, recusar ou cancelar',
        description: 'Disponível apenas com `PAYMENT_GATEWAY=juntos-se-faz` (staging, sem dinheiro real).',
        parameters: [idParam()],
        requestBody: {
          required: true,
          content: json({
            type: 'object',
            required: ['decision'],
            properties: { decision: { type: 'string', enum: ['approve', 'decline', 'cancel'] } },
          }),
        },
        responses: {
          200: { description: 'Pagamento atualizado', content: json(ref('Payment')) },
          400: err('Decisão inválida'),
          404: err('Pagamento não encontrado'),
          409: err('Pagamento já finalizado'),
          502: err('Falha na gateway; o pagamento continua pendente'),
        },
      },
    },
    '/api/mock-gateway/payments/{id}/decision': {
      post: {
        tags: ['Ambiente de testes'],
        summary: '[MOCK] Simula a decisão do usuário no checkout do gateway',
        description: 'Disponível apenas com `PAYMENT_GATEWAY=mock`.',
        parameters: [idParam()],
        requestBody: {
          required: true,
          content: json({
            type: 'object',
            required: ['decision'],
            properties: { decision: { type: 'string', enum: ['approve', 'decline', 'cancel'] } },
          }),
        },
        responses: { 200: { description: 'Pagamento atualizado', content: json(ref('Payment')) } },
      },
    },
  },
  components: {
    schemas: {
      Error: {
        type: 'object',
        properties: {
          error: { type: 'string' },
          details: { type: 'array', items: { type: 'object', properties: { field: { type: 'string' }, message: { type: 'string' } } } },
        },
      },
      Product: {
        type: 'object',
        properties: {
          id: { type: 'string', example: 'cafe-bourbon-250' },
          name: { type: 'string' },
          description: { type: 'string' },
          priceCents: { type: 'integer', example: 4290 },
          image: { type: 'string' },
        },
      },
      CreateOrder: {
        type: 'object',
        required: ['customer', 'address', 'items'],
        properties: {
          customer: {
            type: 'object',
            required: ['name', 'email'],
            properties: {
              name: { type: 'string', example: 'Maria Silva' },
              email: { type: 'string', example: 'maria@email.com' },
              phone: { type: 'string', example: '(64) 99999-0000' },
            },
          },
          address: {
            type: 'object',
            required: ['zip', 'street', 'number', 'neighborhood', 'city', 'state'],
            properties: {
              zip: { type: 'string', example: '01001-000' },
              street: { type: 'string', example: 'Praça da Sé' },
              number: { type: 'string', example: '100' },
              complement: { type: 'string', example: 'Sala 2' },
              neighborhood: { type: 'string', example: 'Sé' },
              city: { type: 'string', example: 'São Paulo' },
              state: { type: 'string', example: 'SP' },
            },
          },
          items: {
            type: 'array',
            items: {
              type: 'object',
              required: ['productId', 'quantity'],
              properties: { productId: { type: 'string', example: 'cafe-bourbon-250' }, quantity: { type: 'integer', example: 2 } },
            },
          },
        },
      },
      Order: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          status: { type: 'string', enum: ['PENDING_PAYMENT', 'PAID', 'FAILED', 'CANCELLED'] },
          totalCents: { type: 'integer' },
          customer: { type: 'object', properties: { name: { type: 'string' }, email: { type: 'string' } } },
          shipping: {
            type: 'object',
            nullable: true,
            description: 'Só cidade e estado, para não expor o endereço completo',
            properties: { city: { type: 'string' }, state: { type: 'string' } },
          },
          items: { type: 'array', items: { type: 'object' } },
          payment: { nullable: true, allOf: [ref('Payment')] },
        },
      },
      Payment: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          orderId: { type: 'string' },
          status: { type: 'string', enum: ['PENDING', 'APPROVED', 'DECLINED', 'CANCELLED', 'ERROR'] },
          gateway: { type: 'string', example: 'mock' },
          amountCents: { type: 'integer' },
          checkoutUrl: { type: 'string', nullable: true },
          pixCode: { type: 'string', nullable: true, description: 'Código Pix simulado, só enquanto o pagamento está pendente' },
        },
      },
      WebhookEvent: {
        type: 'object',
        required: ['event_id', 'payment_id', 'status', 'amount_cents'],
        properties: {
          event_id: { type: 'string' },
          payment_id: { type: 'string' },
          status: { type: 'string', enum: ['APPROVED', 'DECLINED', 'CANCELLED'] },
          amount_cents: { type: 'integer' },
        },
      },
    },
  },
};
