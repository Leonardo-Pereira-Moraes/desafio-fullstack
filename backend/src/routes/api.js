import { Router } from 'express';
import { parse, createOrderSchema, decisionSchema } from '../validation.js';
import { notFound } from '../errors.js';

// Envolve handlers async para que erros cheguem ao middleware de erro.
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function createApiRouter({ db, orders, payments, config }) {
  const router = Router();
  const listProducts = db.prepare('SELECT id, name, description, price_cents, image FROM products ORDER BY price_cents');
  const getProduct = db.prepare('SELECT id, name, description, price_cents, image FROM products WHERE id = ?');
  const toProduct = (p) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    priceCents: p.price_cents,
    image: p.image,
  });

  router.get('/health', (_req, res) => res.json({ status: 'ok' }));

  router.get('/products', (_req, res) => res.json(listProducts.all().map(toProduct)));

  router.get('/products/:id', (req, res) => {
    const product = getProduct.get(req.params.id);
    if (!product) throw notFound('Produto');
    res.json(toProduct(product));
  });

  router.post('/orders', (req, res) => {
    const input = parse(createOrderSchema, req.body);
    res.status(201).json(orders.create(input));
  });

  router.get('/orders/:id', (req, res) => res.json(orders.get(req.params.id)));

  router.post(
    '/orders/:id/payments',
    wrap(async (req, res) => {
      const key = req.get('Idempotency-Key')?.trim() || undefined;
      const { payment, created } = await payments.start(req.params.id, key);
      res.status(created ? 201 : 200).json(payment);
    }),
  );

  router.get('/payments/:id', (req, res) => res.json(payments.get(req.params.id)));

  router.post('/webhooks/payments', (req, res) => {
    const result = payments.handleWebhook(req.body, req.get('x-signature'));
    res.status(200).json({ received: true, ...result });
  });

  // Rotas do gateway SIMULADO: só existem quando PAYMENT_GATEWAY=mock.
  if (config.paymentGateway === 'mock') {
    router.get('/mock-gateway/payments/:id', (req, res) => res.json(payments.get(req.params.id)));
    router.post('/mock-gateway/payments/:id/decision', (req, res) => {
      const { decision } = parse(decisionSchema, req.body);
      payments.emitMockEvent(req.params.id, decision);
      res.json(payments.get(req.params.id));
    });
  }

  // Só existe com gateway de TESTES que permite simular o resultado (Juntos Se Faz staging).
  // Uma gateway de produção não teria decidePayment: lá quem decide é o banco do cliente.
  if (payments.canDecide) {
    router.post(
      '/sandbox/payments/:id/decision',
      wrap(async (req, res) => {
        const { decision } = parse(decisionSchema, req.body);
        res.json(await payments.decide(req.params.id, decision));
      }),
    );
  }

  return router;
}
