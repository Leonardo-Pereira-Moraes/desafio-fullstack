import crypto from 'node:crypto';
import { conflict, notFound, badRequest, badGateway } from '../errors.js';
import { webhookSchema, parse } from '../validation.js';
import { verify, sign } from '../gateways/signature.js';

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
    "UPDATE payments SET gateway_reference = ?, checkout_url = ?, pix_code = ?, updated_at = datetime('now') WHERE id = ?",
  );
  const setOrderStatus = db.prepare("UPDATE orders SET status = ?, updated_at = datetime('now') WHERE id = ?");
  const finishPayment = db.prepare(
    "UPDATE payments SET status = ?, updated_at = datetime('now') WHERE id = ? AND status = 'PENDING'",
  );
  // Limpa a chave para o cliente poder tentar de novo com ela.
  const setPaymentError = db.prepare(
    "UPDATE payments SET status = 'ERROR', idempotency_key = NULL, updated_at = datetime('now') WHERE id = ? AND status = 'PENDING'",
  );
  const markEvent = db.prepare('INSERT OR IGNORE INTO webhook_events (event_id) VALUES (?)');

  const view = (payment, checkoutUrl) => ({
    id: payment.id,
    orderId: payment.order_id,
    status: payment.status,
    gateway: payment.gateway,
    amountCents: payment.amount_cents,
    checkoutUrl,
    pixCode: payment.status === 'PENDING' ? payment.pix_code : null,
  });

  const registerGatewayError = db.transaction((paymentId, orderId) => {
    if (setPaymentError.run(paymentId).changes > 0) setOrderStatus.run('FAILED', orderId);
  });

  async function start(orderId, idempotencyKey) {
    const order = getOrder.get(orderId);
    if (!order) throw notFound('Pedido');

    if (idempotencyKey) {
      const existing = getByKey.get(idempotencyKey);
      if (existing) {
        if (existing.order_id !== orderId) throw conflict('Idempotency-Key já usada em outro pedido');
        // Outra requisição com a mesma chave ainda espera a resposta do gateway.
        if (existing.status === 'PENDING' && !existing.checkout_url) {
          throw conflict('O pagamento ainda está sendo iniciado. Aguarde alguns segundos.');
        }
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
    setOrderStatus.run('PENDING_PAYMENT', orderId);

    let result;
    try {
      result = await gateway.createPayment({
        paymentId,
        orderId,
        amountCents: order.total_cents,
        customer: { name: order.customer_name, email: order.customer_email },
      });
    } catch (err) {
      console.error(`Falha no gateway ao criar o pagamento ${paymentId}:`, err.message);
      registerGatewayError(paymentId, orderId);
      throw badGateway('Não foi possível iniciar o pagamento agora. Tente novamente.');
    }
    setReference.run(result.gatewayReference, result.checkoutUrl, result.pixCode ?? null, paymentId);

    return { payment: view(getPayment.get(paymentId), result.checkoutUrl), created: true };
  }

  function get(paymentId) {
    const payment = getPayment.get(paymentId);
    if (!payment) throw notFound('Pagamento');
    return view(payment, payment.status === 'PENDING' ? payment.checkout_url : null);
  }

  // finishPayment só altera quem está PENDING: se chegarem dois resultados, vale o primeiro.
  const settle = db.transaction((payment, status) => {
    if (finishPayment.run(status, payment.id).changes === 0) return false;
    setOrderStatus.run(ORDER_STATUS_BY_PAYMENT[status], payment.order_id);
    return true;
  });

  // O staging aceita aprovar até um pagamento cancelado, por isso a validação fica aqui.
  async function decide(paymentId, decision) {
    const payment = getPayment.get(paymentId);
    if (!payment) throw notFound('Pagamento');
    if (payment.status !== 'PENDING') throw conflict('Este pagamento já foi finalizado');
    if (payment.gateway !== gateway.name) throw conflict('Este pagamento foi criado em outra gateway');
    if (!payment.gateway_reference) throw conflict('O pagamento ainda está sendo iniciado. Aguarde alguns segundos.');

    let status;
    try {
      status = await gateway.decidePayment(payment.gateway_reference, decision);
    } catch (err) {
      console.error(`Falha no gateway ao finalizar o pagamento ${paymentId}:`, err.message);
      throw badGateway('Não foi possível falar com a gateway agora. Tente novamente.');
    }
    if (!settle(payment, status)) throw conflict('Este pagamento já foi finalizado');
    return get(paymentId);
  }

  const applyEvent = db.transaction((event) => {
    if (markEvent.run(event.event_id).changes === 0) return { duplicate: true };

    const payment = getPayment.get(event.payment_id);
    if (!payment) throw notFound('Pagamento');
    if (payment.amount_cents !== event.amount_cents) {
      throw badRequest('Valor do evento não confere com o pagamento');
    }
    if (payment.status !== 'PENDING') return { ignored: true };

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

  // Só na simulação local: faz o papel da gateway avisando o resultado.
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

  return { start, get, decide, canDecide: Boolean(gateway.decidePayment), handleWebhook, emitMockEvent };
}
