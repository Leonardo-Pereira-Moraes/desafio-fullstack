/**
 * Adapter da gateway Juntos Se Faz (ambiente staging).
 * Documentação: https://www.juntosefaz.com.br/gateway/docs
 *
 * É o único arquivo que conhece os detalhes dessa API: URL, token, valor em reais
 * e nomes de status. O resto do projeto usa centavos e os nossos próprios status.
 *
 * O staging não guarda estado: aprovar, recusar ou cancelar funciona sempre, sem
 * verificar o que aconteceu antes. Quem garante as transições é o nosso banco.
 */
const DEFAULT_BASE_URL = 'https://www.juntosefaz.com.br/gateway/api/v1';
const TIMEOUT_MS = 8000;

// Status da gateway -> nosso status.
const STATUS = {
  approved: 'APPROVED',
  declined: 'DECLINED',
  cancelled: 'CANCELLED',
};

const ERROR_BY_HTTP = {
  401: 'token ausente ou inválido (confira GATEWAY_API_KEY)',
  422: 'valor do pagamento rejeitado',
  429: 'limite de requisições atingido',
  503: 'ambiente de testes indisponível',
};

export function createJuntosSeFazGateway({ gatewayApiKey, gatewayBaseUrl, frontendUrl, gatewayTimeoutMs = TIMEOUT_MS }) {
  if (!gatewayApiKey) {
    throw new Error('Defina GATEWAY_API_KEY no arquivo backend/.env para usar a gateway Juntos Se Faz.');
  }
  const baseUrl = (gatewayBaseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');

  async function post(path, body) {
    let res;
    let data;
    try {
      res = await fetch(`${baseUrl}${path}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${gatewayApiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(gatewayTimeoutMs),
      });
      data = await res.json().catch((err) => {
        if (err.name === 'TimeoutError') throw err;
        return null; // resposta sem JSON válido: tratada logo abaixo
      });
    } catch (err) {
      const reason = err.name === 'TimeoutError' ? 'tempo de resposta esgotado' : 'falha de conexão';
      throw new Error(`Juntos Se Faz: ${reason}`);
    }
    if (!res.ok) throw new Error(`Juntos Se Faz: ${ERROR_BY_HTTP[res.status] ?? 'erro inesperado'} (HTTP ${res.status})`);
    if (!data) throw new Error('Juntos Se Faz: resposta em formato inesperado');
    return data;
  }

  return {
    name: 'juntos-se-faz',

    /** Cria a cobrança Pix. Não enviamos dados pessoais: a gateway pede só dados fictícios. */
    async createPayment({ paymentId, amountCents }) {
      const data = await post('/payments', {
        amount: amountCents / 100, // a gateway trabalha em reais
        currency: 'BRL',
        method: 'pix',
        reference: paymentId,
      });
      if (!data.id || data.status !== 'pending') throw new Error('Juntos Se Faz: resposta em formato inesperado');
      return {
        gatewayReference: data.id,
        pixCode: data.pix_code ?? null,
        checkoutUrl: `${frontendUrl}/pagamento/${paymentId}`,
      };
    },

    /** Simula o resultado (approve | decline | cancel) e devolve o nosso status. */
    async decidePayment(gatewayReference, decision) {
      const data = await post(`/payments/${encodeURIComponent(gatewayReference)}/${decision}`, {});
      const status = STATUS[data.status];
      if (!status) throw new Error('Juntos Se Faz: resposta em formato inesperado');
      return status;
    },
  };
}
