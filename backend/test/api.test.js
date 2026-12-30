import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { sign } from '../src/gateways/signature.js';

const config = loadConfig({ dbFile: ':memory:', webhookSecret: 'test-secret', paymentGateway: 'mock' });
let server;
let base;

before(async () => {
  const { app } = createApp(config);
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  base = `http://localhost:${server.address().port}/api`;
});
after(() => server.close());

const call = async (path, { method = 'GET', body, headers = {}, raw } = {}) => {
  const res = await fetch(base + path, {
    method,
    headers: { ...(raw ? {} : { 'content-type': 'application/json' }), ...headers },
    body: raw ?? (body ? JSON.stringify(body) : undefined),
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
};

const customer = { name: 'Maria Silva', email: 'maria@email.com', phone: '(64) 99999-0000' };
const address = {
  zip: '01001-000',
  street: 'Praça da Sé',
  number: '100',
  neighborhood: 'Sé',
  city: 'São Paulo',
  state: 'SP',
};
const newOrder = (items = [{ productId: 'cafe-bourbon-250', quantity: 2 }]) =>
  call('/orders', { method: 'POST', body: { customer, address, items } });

test('lista produtos', async () => {
  const { status, data } = await call('/products');
  assert.equal(status, 200);
  assert.ok(data.length >= 3);
});

test('cria pedido calculando o total no servidor', async () => {
  const { status, data } = await call('/orders', {
    method: 'POST',
    body: { customer, address, items: [{ productId: 'cafe-bourbon-250', quantity: 2 }], totalCents: 1 },
  });
  assert.equal(status, 201);
  assert.equal(data.totalCents, 4290 * 2);
  assert.equal(data.status, 'PENDING_PAYMENT');
});

test('rejeita dados inválidos', async () => {
  const bad = await call('/orders', { method: 'POST', body: { customer: { name: 'A', email: 'x' }, items: [] } });
  assert.equal(bad.status, 400);
  assert.ok(bad.data.details.length >= 2);
  const missing = await newOrder([{ productId: 'nao-existe', quantity: 1 }]);
  assert.equal(missing.status, 400);
});

test('exige um endereço de entrega válido', async () => {
  const items = [{ productId: 'kit-v60', quantity: 1 }];
  const fields = async (body) => {
    const { status, data } = await call('/orders', { method: 'POST', body: { customer, items, ...body } });
    assert.equal(status, 400);
    return data.details.map((d) => d.field);
  };
  assert.deepEqual(await fields({}), ['address']);
  assert.deepEqual(await fields({ address: { ...address, zip: '123' } }), ['address.zip']);
  assert.deepEqual(await fields({ address: { ...address, street: ' ', state: 'XX' } }), ['address.street', 'address.state']);
});

test('consulta do pedido mostra só a cidade, sem o endereço completo', async () => {
  const { data } = await newOrder();
  assert.deepEqual(data.shipping, { city: 'São Paulo', state: 'SP' });
  assert.doesNotMatch(JSON.stringify(data), /Praça da Sé|01001/);
});

test('fluxo completo: pedido -> pagamento -> webhook aprovado -> pago', async () => {
  const order = (await newOrder()).data;
  const pay = await call(`/orders/${order.id}/payments`, { method: 'POST' });
  assert.equal(pay.status, 201);
  assert.equal(pay.data.status, 'PENDING');
  assert.match(pay.data.checkoutUrl, /mock-gateway/);

  const decision = await call(`/mock-gateway/payments/${pay.data.id}/decision`, {
    method: 'POST',
    body: { decision: 'approve' },
  });
  assert.equal(decision.data.status, 'APPROVED');

  const final = await call(`/orders/${order.id}`);
  assert.equal(final.data.status, 'PAID');
  assert.equal(final.data.payment.status, 'APPROVED');

  const again = await call(`/orders/${order.id}/payments`, { method: 'POST' });
  assert.equal(again.status, 409);
});

test('pagamento recusado marca falha e permite nova tentativa', async () => {
  const order = (await newOrder()).data;
  const pay = (await call(`/orders/${order.id}/payments`, { method: 'POST' })).data;
  await call(`/mock-gateway/payments/${pay.id}/decision`, { method: 'POST', body: { decision: 'decline' } });
  assert.equal((await call(`/orders/${order.id}`)).data.status, 'FAILED');

  const retry = await call(`/orders/${order.id}/payments`, { method: 'POST' });
  assert.equal(retry.status, 201);
  assert.equal((await call(`/orders/${order.id}`)).data.status, 'PENDING_PAYMENT');
});

test('cancelamento marca o pedido como cancelado', async () => {
  const order = (await newOrder()).data;
  const pay = (await call(`/orders/${order.id}/payments`, { method: 'POST' })).data;
  await call(`/mock-gateway/payments/${pay.id}/decision`, { method: 'POST', body: { decision: 'cancel' } });
  assert.equal((await call(`/orders/${order.id}`)).data.status, 'CANCELLED');
});

test('Idempotency-Key não duplica pagamento', async () => {
  const order = (await newOrder()).data;
  const headers = { 'Idempotency-Key': 'abc-123' };
  const first = await call(`/orders/${order.id}/payments`, { method: 'POST', headers });
  const second = await call(`/orders/${order.id}/payments`, { method: 'POST', headers });
  assert.equal(first.status, 201);
  assert.equal(second.status, 200);
  assert.equal(second.data.id, first.data.id);
  assert.ok(second.data.checkoutUrl);
});

test('não permite dois pagamentos em andamento no mesmo pedido', async () => {
  const order = (await newOrder()).data;
  await call(`/orders/${order.id}/payments`, { method: 'POST' });
  const second = await call(`/orders/${order.id}/payments`, { method: 'POST' });
  assert.equal(second.status, 409);
});

test('webhook rejeita assinatura inválida e valor divergente', async () => {
  const order = (await newOrder()).data;
  const pay = (await call(`/orders/${order.id}/payments`, { method: 'POST' })).data;
  const body = JSON.stringify({ event_id: 'e1', payment_id: pay.id, status: 'APPROVED', amount_cents: pay.amountCents });

  const noSig = await call('/webhooks/payments', { method: 'POST', raw: body, headers: { 'x-signature': 'deadbeef' } });
  assert.equal(noSig.status, 401);

  const wrongAmount = JSON.stringify({ event_id: 'e2', payment_id: pay.id, status: 'APPROVED', amount_cents: 1 });
  const bad = await call('/webhooks/payments', {
    method: 'POST',
    raw: wrongAmount,
    headers: { 'x-signature': sign(Buffer.from(wrongAmount), config.webhookSecret) },
  });
  assert.equal(bad.status, 400);
  assert.equal((await call(`/orders/${order.id}`)).data.status, 'PENDING_PAYMENT');
});

test('webhook repetido é ignorado e pagamento final não é reaberto', async () => {
  const order = (await newOrder()).data;
  const pay = (await call(`/orders/${order.id}/payments`, { method: 'POST' })).data;
  const send = (event) => {
    const raw = JSON.stringify(event);
    return call('/webhooks/payments', {
      method: 'POST',
      raw,
      headers: { 'x-signature': sign(Buffer.from(raw), config.webhookSecret) },
    });
  };
  const approved = { event_id: 'evt-1', payment_id: pay.id, status: 'APPROVED', amount_cents: pay.amountCents };
  assert.equal((await send(approved)).data.updated, true);
  assert.equal((await send(approved)).data.duplicate, true);

  const late = await send({ ...approved, event_id: 'evt-2', status: 'DECLINED' });
  assert.equal(late.data.ignored, true);
  assert.equal((await call(`/orders/${order.id}`)).data.status, 'PAID');
});

test('falha do gateway responde 502 e permite tentar de novo com a mesma chave', async (t) => {
  t.mock.method(console, 'error', () => {});
  let online = false;
  const gateway = {
    name: 'mock',
    async createPayment({ paymentId }) {
      if (!online) throw new Error('timeout');
      return { gatewayReference: `ref_${paymentId}`, checkoutUrl: 'http://localhost/checkout' };
    },
  };
  const { app } = createApp(config, { gateway });
  const other = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  t.after(() => other.close());

  const send = async (path, { headers = {}, body, method = 'POST' } = {}) => {
    const res = await fetch(`http://localhost:${other.address().port}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, data: await res.json() };
  };

  const order = (await send('/orders', { body: { customer, address, items: [{ productId: 'kit-v60', quantity: 1 }] } })).data;
  const headers = { 'Idempotency-Key': 'tentativa-1' };

  const failed = await send(`/orders/${order.id}/payments`, { headers });
  assert.equal(failed.status, 502);
  assert.match(failed.data.error, /Tente novamente/);
  const after = (await send(`/orders/${order.id}`, { method: 'GET' })).data;
  assert.equal(after.status, 'FAILED');
  assert.equal(after.payment.status, 'ERROR');

  online = true;
  const retry = await send(`/orders/${order.id}/payments`, { headers });
  assert.equal(retry.status, 201);
  assert.ok(retry.data.checkoutUrl);
});
