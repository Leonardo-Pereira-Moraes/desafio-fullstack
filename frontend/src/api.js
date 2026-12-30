const BASE = import.meta.env.VITE_API_URL ?? '';
const OFFLINE = 'Não foi possível conectar ao servidor. Tente novamente.';

export class ApiError extends Error {
  constructor(message, status, details) {
    super(message);
    this.status = status;
    this.details = details ?? [];
  }
}

async function request(path, { method = 'GET', body, headers } = {}) {
  let res;
  try {
    res = await fetch(`${BASE}/api${path}`, {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(OFFLINE, 0);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(data?.error ?? OFFLINE, res.status, data?.details);
  return data;
}

export const api = {
  products: () => request('/products'),
  createOrder: (payload) => request('/orders', { method: 'POST', body: payload }),
  getOrder: (id) => request(`/orders/${id}`),
  startPayment: (orderId, idempotencyKey) =>
    request(`/orders/${orderId}/payments`, { method: 'POST', headers: { 'Idempotency-Key': idempotencyKey } }),
  getPayment: (id) => request(`/payments/${id}`),
  sandboxDecision: (paymentId, decision) =>
    request(`/sandbox/payments/${paymentId}/decision`, { method: 'POST', body: { decision } }),
  mockDecision: (paymentId, decision) =>
    request(`/mock-gateway/payments/${paymentId}/decision`, { method: 'POST', body: { decision } }),
};
