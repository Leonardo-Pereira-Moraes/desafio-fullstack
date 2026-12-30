import 'dotenv/config';

// Valor do .env.example: serve para rodar localmente, mas é público.
const EXAMPLE_SECRET = 'troque-por-um-segredo-longo';

export function loadConfig(overrides = {}) {
  const config = {
    nodeEnv: process.env.NODE_ENV ?? 'development',
    port: Number(process.env.PORT ?? 3001),
    dbFile: process.env.DB_FILE ?? './data/loja.db',
    frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:5173',
    publicApiUrl: process.env.PUBLIC_API_URL ?? 'http://localhost:3001',
    paymentGateway: process.env.PAYMENT_GATEWAY ?? 'mock',
    // Segredo usado para assinar/verificar webhooks. Nunca vai para o frontend.
    webhookSecret: process.env.WEBHOOK_SECRET ?? '',
    gatewayApiKey: process.env.GATEWAY_API_KEY ?? '',
    gatewayBaseUrl: process.env.GATEWAY_BASE_URL ?? '',
    ...overrides,
  };

  if (!config.webhookSecret) {
    throw new Error('Defina WEBHOOK_SECRET no arquivo backend/.env (veja o .env.example).');
  }
  if (config.nodeEnv === 'production' && config.webhookSecret === EXAMPLE_SECRET) {
    throw new Error('Em produção, troque o WEBHOOK_SECRET de exemplo por um valor secreto.');
  }
  return config;
}
