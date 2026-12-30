import { createMockGateway } from './mock.js';
import { createJuntosSeFazGateway } from './juntos-se-faz.js';

export function createGateway(config) {
  switch (config.paymentGateway) {
    case 'mock':
      return createMockGateway(config);
    case 'juntos-se-faz':
      return createJuntosSeFazGateway(config);
    default:
      throw new Error(`Gateway de pagamento não suportado: ${config.paymentGateway}`);
  }
}
