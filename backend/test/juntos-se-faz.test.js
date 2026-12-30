import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createJuntosSeFazGateway } from '../src/gateways/juntos-se-faz.js';

// Servidor local que faz o papel da gateway: os testes não usam internet nem token real.
let server;
let gateway;
let requests;
let respond;

const reply = (status, body) => (res) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
};

before(async () => {
  server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      requests.push({ method: req.method, url: req.url, auth: req.headers.authorization, body: JSON.parse(raw) });
      respond(res);
    });
  });
  await new Promise((resolve) => server.listen(0, resolve));
  gateway = createJuntosSeFazGateway({
    gatewayApiKey: 'token-de-teste',
    gatewayBaseUrl: `http://localhost:${server.address().port}/v1/`,
    frontendUrl: 'http://loja',
    gatewayTimeoutMs: 200,
  });
});
after(() => {
  server.closeAllConnections();
  server.close();
});
beforeEach(() => {
  requests = [];
});

const newPayment = () => gateway.createPayment({ paymentId: 'pay-1', amountCents: 4290 });

test('cria o Pix enviando o valor em reais e o token no cabeçalho', async () => {
  respond = reply(201, { id: 'payments_abc', status: 'pending', pix_code: 'SIMULATED_PIX_1' });
  assert.deepEqual(await newPayment(), {
    gatewayReference: 'payments_abc',
    pixCode: 'SIMULATED_PIX_1',
    checkoutUrl: 'http://loja/pagamento/pay-1',
  });
  assert.deepEqual(requests, [
    {
      method: 'POST',
      url: '/v1/payments',
      auth: 'Bearer token-de-teste',
      body: { amount: 42.9, currency: 'BRL', method: 'pix', reference: 'pay-1' },
    },
  ]);
});

test('converte o resultado da gateway para os nossos status', async () => {
  const cases = { approve: 'approved', decline: 'declined', cancel: 'cancelled' };
  for (const [decision, status] of Object.entries(cases)) {
    respond = reply(200, { id: 'payments_abc', status });
    assert.equal(await gateway.decidePayment('payments_abc', decision), status.toUpperCase());
    assert.equal(requests.at(-1).url, `/v1/payments/payments_abc/${decision}`);
  }
});

test('erros da gateway viram mensagens claras e sem o token', async () => {
  const cases = { 401: /token/, 422: /valor/, 429: /limite/, 503: /indisponível/, 500: /inesperado/ };
  for (const [status, message] of Object.entries(cases)) {
    respond = reply(Number(status), { error: 'x' });
    await assert.rejects(newPayment(), (err) => {
      assert.match(err.message, message);
      assert.doesNotMatch(err.message, /token-de-teste/);
      return true;
    });
  }
});

test('resposta fora do formato esperado é recusada', async () => {
  respond = reply(201, '<html>');
  await assert.rejects(newPayment(), /formato inesperado/);
  respond = reply(200, { id: 'payments_abc', status: 'pending' });
  await assert.rejects(gateway.decidePayment('payments_abc', 'approve'), /formato inesperado/);
});

test('desiste quando a gateway demora demais', async () => {
  respond = () => {}; // nunca responde
  await assert.rejects(newPayment(), /tempo de resposta esgotado/);
});

test('não inicia sem o token', () => {
  assert.throws(() => createJuntosSeFazGateway({ gatewayApiKey: '' }), /GATEWAY_API_KEY/);
});
