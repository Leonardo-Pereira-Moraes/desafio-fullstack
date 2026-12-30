import crypto from 'node:crypto';
import { conflict, notFound, badRequest } from '../errors.js';
import { webhookSchema, parse } from '../validation.js';
import { verify, sign } from '../gateways/signature.js';

// Mapa: status do pagamento -> novo status do pedido.
const ORDER_STATUS_BY_PAYMENT = {
  APPROVED: 'PAID',
  DECLINED: 'FAILED',
  CANCELLED: 'CANCELLED',
};

export function createPaymentService({ db, gateway, config }) {
  const getOrder = db.prepare('SELECT * FROM orders WHERE id = ?');
  const getPayment = db.prepare('SELECT * FROM payments WHERE id = ?');
  const getByKey = db.prepare('SELECT * FROM payments WHERE idempotency_key = ?');
  const getPendingForOrder = db.prepare("SELECT * FROM payments WHERE order_id = ? AND status = 'PENDING'");
  const insertPayment = db.prepare(
    `INSERT INTO payments (id, order_id, gateway, amount_cents, status, idempotency_key)
     VALUES (@id, @orderId, @gateway, @amount, 'PENDING', @key)`,
  );
  const setReference = db.prepare(
    "UPDATE payments SET gateway_reference = ?, checkout_url = ?, updated_at = datetime('now') WHERE id = ?",
  );
  const setOrderStatus = db.prepare("UPDATE orders SET status = ?, updated_at = datetime('now') WHERE id = ?");
  const finishPayment = db.prepare(
    "UPDATE payments SET status = ?, updated_at = datetime('now') WHERE id = ? AND status = 'PENDING'",
  );
  const markEvent = db.prepare('INSERT OR IGNORE INTO webhook_events (event_id) VALUES (?)');

  const view = (payment, checkoutUrl) => ({
    id: payment.id,
    orderId: payment.order_id,
    status: payment.status,
    gateway: payment.gateway,
    amountCents: payment.amount_cents,
    checkoutUrl,
  });

  /** Cria (ou reaproveita) um pagamento para o pedido. */
  async function start(orderId, idempotencyKey) {
    const order = getOrder.get(orderId);
    if (!order) throw notFound('Pedido');

    // Idempotência: mesma chave devolve o mesmo pagamento, sem duplicar cobrança.
    if (idempotencyKey) {
      const existing = getByKey.get(idempotencyKey);
      if (existing) {
        if (existing.order_id !== orderId) throw conflict('Idempotency-Key já usada em outro pedido');
        return { payment: view(existing, existing.checkout_url ?? null), created: false };
      }
    }

    if (order.status === 'PAID') throw conflict('Pedido já foi pago');
    const pending = getPendingForOrder.get(orderId);
    if (pending) throw conflict('Já existe um pagamento em andamento para este pedido');

    const paymentId = crypto.randomUUID();
    insertPayment.run({
      id: paymentId,
      orderId,
      gateway: gateway.name,
      amount: order.total_cents,
      key: idempotencyKey ?? null,
    });
    // Nova tentativa depois de falha/cancelamento volta o pedido para "aguardando".
    setOrderStatus.run('PENDING_PAYMENT', orderId);

    const { gatewayReference, checkoutUrl } = await gateway.createPayment({
      paymentId,
      orderId,
      amountCents: order.total_cents,
      customer: { name: order.customer_name, email: order.customer_email },
    });
    setReference.run(gatewayReference, checkoutUrl, paymentId);

    return { payment: view(getPayment.get(paymentId), checkoutUrl), created: true };
  }

  function get(paymentId) {
    const payment = getPayment.get(paymentId);
    if (!payment) throw notFound('Pagamento');
    return view(payment, payment.status === 'PENDING' ? payment.checkout_url : null);
  }

  /**
   * Processa um webhook. Precisa do corpo BRUTO para validar a assinatura.
   * Regras: assinatura válida, evento processado uma única vez, valor conferido
   * e transição permitida somente a partir de PENDING.
   */
  const applyEvent = db.transaction((event) => {
    if (markEvent.run(event.event_id).changes === 0) return { duplicate: true };

    const payment = getPayment.get(event.payment_id);
    if (!payment) throw notFound('Pagamento');
    if (payment.amount_cents !== event.amount_cents) {
      throw badRequest('Valor do evento não confere com o pagamento');
    }
    if (payment.status !== 'PENDING') return { ignored: true }; // já finalizado: não reabre.

    finishPayment.run(event.status, payment.id);
    setOrderStatus.run(ORDER_STATUS_BY_PAYMENT[event.status], payment.order_id);
    return { updated: true };
  });

  function handleWebhook(rawBody, signature) {
    if (!verify(rawBody, signature, config.webhookSecret)) {
      const err = new Error('Assinatura inválida');
      err.status = 401;
      throw err;
    }
    let json;
    try {
      json = JSON.parse(rawBody.toString('utf8'));
    } catch {
      throw badRequest('JSON inválido');
    }
    return applyEvent(parse(webhookSchema, json));
  }

  /** Usado apenas pelo gateway MOCK para simular a notificação do provedor. */
  function emitMockEvent(paymentId, decision) {
    const payment = getPayment.get(paymentId);
    if (!payment) throw notFound('Pagamento');
    const status = { approve: 'APPROVED', decline: 'DECLINED', cancel: 'CANCELLED' }[decision];
    const body = Buffer.from(
      JSON.stringify({
        event_id: crypto.randomUUID(),
        payment_id: payment.id,
        status,
        amount_cents: payment.amount_cents,
      }),
    );
    return handleWebhook(body, sign(body, config.webhookSecret));
  }

  return { start, get, handleWebhook, emitMockEvent };
}
