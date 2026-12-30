// Simulação local: não faz nenhuma cobrança.
export function createMockGateway({ frontendUrl }) {
  return {
    name: 'mock',
    async createPayment({ paymentId }) {
      return {
        gatewayReference: `mock_${paymentId}`,
        checkoutUrl: `${frontendUrl}/mock-gateway/${paymentId}`,
      };
    },
  };
}
