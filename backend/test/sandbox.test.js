import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

const STATUS = { approve: 'APPROVED', decline: 'DECLINED', cancel: 'CANCELLED' };
let decidePayment;
const gateway = {
  name: 'juntos-se-faz',
  createPayment: async ({ paymentId }) => ({
    gatewayReference: `payments_${paymentId}`,
    pixCode: 'SIMULATED_PIX',
    checkoutUrl: `http://loja/pagamento/${paymentId}`,
  }),
  decidePayment: (...args) => decidePayment(...args),
};

let server;
before(async () => {
  const config = loadConfig({ dbFile: ':memory:', webhookSecret: 'test-secret', paymentGateway: 'juntos-se-faz' });
  const { app } = createApp(config, { gateway });
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
});
after(() => server.close());
beforeEach(() => {
  decidePayment = async (_reference, decision) => STATUS[decision];
});

const call = async (path, body, method = 'POST') => {
  const res = await fetch(`http://localhost:${server.address().port}/api${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json() };
};
const getOrder = async (id) => (await call(`/orders/${id}`, null, 'GET')).data;
const decide = (id, decision) => call(`/sandbox/payments/${id}/decision`, { decision });
const newPayment = async () => {
  const customer = { name: 'Maria Silva', email: 'maria@email.com' };
  const address = { zip: '01001000', street: 'Praça da Sé', number: '1', neighborhood: 'Sé', city: 'São Paulo', state: 'SP' };
  const order = (await call('/orders', { customer, address, items: [{ productId: 'kit-v60', quantity: 1 }] })).data;
  return (await call(`/orders/${order.id}/payments`)).data;
};

test('pagamento pendente traz o código Pix', async () => {
  const payment = await newPayment();
  assert.equal(payment.pixCode, 'SIMULATED_PIX');
  assert.equal((await call(`/payments/${payment.id}`, null, 'GET')).data.pixCode, 'SIMULATED_PIX');
});

test('resultado da gateway atualiza pagamento e pedido', async () => {
  const expected = { approve: 'PAID', decline: 'FAILED', cancel: 'CANCELLED' };
  for (const [decision, orderStatus] of Object.entries(expected)) {
    const payment = await newPayment();
    const { status, data } = await decide(payment.id, decision);
    assert.equal(status, 200);
    assert.equal(data.status, STATUS[decision]);
    assert.equal(data.pixCode, null);
    assert.equal((await getOrder(payment.orderId)).status, orderStatus);
  }
});

test('pagamento cancelado não pode ser aprovado depois', async () => {
  const payment = await newPayment();
  await decide(payment.id, 'cancel');
  let called = false;
  decidePayment = async () => {
    called = true;
    return 'APPROVED';
  };
  assert.equal((await decide(payment.id, 'approve')).status, 409);
  assert.equal(called, false);
  assert.equal((await getOrder(payment.orderId)).status, 'CANCELLED');
});

test('com duas decisões ao mesmo tempo, só a primeira vale', async () => {
  const payment = await newPayment();
  const results = await Promise.all([decide(payment.id, 'cancel'), decide(payment.id, 'approve')]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  const winner = results.find((r) => r.status === 200).data;
  assert.equal((await getOrder(payment.orderId)).payment.status, winner.status);
});

test('gateway fora do ar mantém o pagamento pendente', async (t) => {
  t.mock.method(console, 'error', () => {});
  const payment = await newPayment();
  decidePayment = async () => {
    throw new Error('timeout');
  };
  assert.equal((await decide(payment.id, 'approve')).status, 502);
  assert.equal((await getOrder(payment.orderId)).status, 'PENDING_PAYMENT');
});

test('decisão desconhecida é recusada', async () => {
  const payment = await newPayment();
  assert.equal((await decide(payment.id, 'refund')).status, 400);
});
