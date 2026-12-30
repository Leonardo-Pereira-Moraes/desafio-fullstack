import 'dotenv/config';

export function loadConfig(overrides = {}) {
  return {
    port: Number(process.env.PORT ?? 3001),
    dbFile: process.env.DB_FILE ?? './data/loja.db',
    frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:5173',
    publicApiUrl: process.env.PUBLIC_API_URL ?? 'http://localhost:3001',
    paymentGateway: process.env.PAYMENT_GATEWAY ?? 'mock',
    // Segredo usado para assinar/verificar webhooks. Nunca vai para o frontend.
    webhookSecret: process.env.WEBHOOK_SECRET ?? 'dev-only-secret-change-me',
    gatewayApiKey: process.env.GATEWAY_API_KEY ?? '',
    gatewayBaseUrl: process.env.GATEWAY_BASE_URL ?? '',
    ...overrides,
  };
}
