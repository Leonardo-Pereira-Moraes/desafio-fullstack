import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from './config.js';
import { createApp } from './app.js';

const config = loadConfig();
fs.mkdirSync(path.dirname(config.dbFile), { recursive: true });

const { app } = createApp(config);
app.listen(config.port, () => {
  console.log(`API rodando em http://localhost:${config.port} (gateway: ${config.paymentGateway})`);
  console.log(`Documentação: http://localhost:${config.port}/docs`);
});
