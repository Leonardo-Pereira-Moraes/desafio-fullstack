import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';

test('não inicia sem WEBHOOK_SECRET', () => {
  assert.throws(() => loadConfig({ webhookSecret: '' }), /WEBHOOK_SECRET/);
});

test('recusa o segredo de exemplo em produção, mas aceita localmente', () => {
  const webhookSecret = 'troque-por-um-segredo-longo';
  assert.throws(() => loadConfig({ nodeEnv: 'production', webhookSecret }), /produção/);
  assert.equal(loadConfig({ nodeEnv: 'development', webhookSecret }).webhookSecret, webhookSecret);
});
