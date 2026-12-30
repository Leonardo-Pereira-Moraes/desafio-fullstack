import { createMockGateway } from './mock.js';

export function createGateway(config) {
  switch (config.paymentGateway) {
    case 'mock':
      return createMockGateway(config);
    default:
      // Ponto de extensão: adicionar aqui o adapter do sandbox real
      // (ex.: JuntosSeFaz ou Pagsmile), usando config.gatewayApiKey e
      // config.gatewayBaseUrl no backend.
      throw new Error(`Gateway de pagamento não suportado: ${config.paymentGateway}`);
  }
}
