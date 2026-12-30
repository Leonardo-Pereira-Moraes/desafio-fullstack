/**
 * GATEWAY SIMULADO (MOCK).
 *
 * Não existe cobrança real. Ele imita o comportamento de um gateway com checkout
 * hospedado: cria o pagamento, devolve uma URL de checkout e, quando o usuário
 * decide (aprovar/recusar/cancelar), notifica a API por webhook assinado.
 *
 * Para usar um sandbox real, implemente a mesma interface em outro arquivo
 * (createPayment) e selecione com PAYMENT_GATEWAY. Veja gateways/index.js.
 */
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
