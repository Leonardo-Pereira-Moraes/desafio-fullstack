import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import swaggerUi from 'swagger-ui-express';
import { createDb } from './db.js';
import { createGateway } from './gateways/index.js';
import { createOrderService } from './services/orders.js';
import { createPaymentService } from './services/payments.js';
import { createApiRouter } from './routes/api.js';
import { openapi } from './openapi.js';
import { HttpError } from './errors.js';

export function createApp(config, { db = createDb(config.dbFile), gateway = createGateway(config) } = {}) {
  const orders = createOrderService(db);
  const payments = createPaymentService({ db, gateway, config });

  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: config.frontendUrl }));
  app.use(rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false }));

  // O webhook precisa do corpo bruto para validar a assinatura HMAC.
  app.use('/api/webhooks/payments', express.raw({ type: '*/*', limit: '10kb' }));
  app.use(express.json({ limit: '50kb' }));

  app.use('/docs', swaggerUi.serve, swaggerUi.setup(openapi));
  app.get('/openapi.json', (_req, res) => res.json(openapi));
  app.use('/api', createApiRouter({ db, orders, payments, config }));

  app.use((_req, _res, next) => next(new HttpError(404, 'Rota não encontrada')));

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'JSON inválido' });
    }
    const status = err.status ?? 500;
    if (status >= 500) console.error(err);
    // Só mensagens escritas por nós (HttpError) podem aparecer em erros 5xx.
    const hideMessage = status >= 500 && !(err instanceof HttpError);
    res.status(status).json({
      error: hideMessage ? 'Erro interno do servidor' : err.message,
      ...(err.details ? { details: err.details } : {}),
    });
  });

  return { app, db };
}
