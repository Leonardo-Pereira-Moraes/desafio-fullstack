import crypto from 'node:crypto';
import { notFound, badRequest } from '../errors.js';

export function createOrderService(db) {
  const getProduct = db.prepare('SELECT * FROM products WHERE id = ?');
  const insertOrder = db.prepare(
    `INSERT INTO orders (
       id, customer_name, customer_email, customer_phone,
       shipping_zip, shipping_street, shipping_number, shipping_complement,
       shipping_neighborhood, shipping_city, shipping_state, total_cents, status
     ) VALUES (
       @id, @name, @email, @phone,
       @zip, @street, @number, @complement,
       @neighborhood, @city, @state, @total, 'PENDING_PAYMENT'
     )`,
  );
  const insertItem = db.prepare(
    `INSERT INTO order_items (order_id, product_id, product_name, unit_price_cents, quantity)
     VALUES (?, ?, ?, ?, ?)`,
  );
  const getOrder = db.prepare('SELECT * FROM orders WHERE id = ?');
  const getItems = db.prepare('SELECT product_id, product_name, unit_price_cents, quantity FROM order_items WHERE order_id = ?');
  const getLastPayment = db.prepare('SELECT * FROM payments WHERE order_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1');

  const create = db.transaction(({ customer, address, items }) => {
    const merged = new Map();
    for (const item of items) {
      merged.set(item.productId, (merged.get(item.productId) ?? 0) + item.quantity);
    }

    let total = 0;
    const lines = [];
    for (const [productId, quantity] of merged) {
      const product = getProduct.get(productId);
      if (!product) throw badRequest(`Produto inexistente: ${productId}`);
      if (quantity > 10) throw badRequest(`Máximo de 10 unidades de "${product.name}"`);
      // O preço vem do banco, nunca do cliente.
      total += product.price_cents * quantity;
      lines.push({ product, quantity });
    }

    const id = crypto.randomUUID();
    insertOrder.run({
      id,
      name: customer.name,
      email: customer.email,
      phone: customer.phone || null,
      zip: address.zip,
      street: address.street,
      number: address.number,
      complement: address.complement || null,
      neighborhood: address.neighborhood,
      city: address.city,
      state: address.state,
      total,
    });
    for (const { product, quantity } of lines) {
      insertItem.run(id, product.id, product.name, product.price_cents, quantity);
    }
    return id;
  });

  function maskEmail(email) {
    const [user, domain] = email.split('@');
    return `${user.slice(0, 2)}***@${domain}`;
  }

  function toView(order) {
    const payment = getLastPayment.get(order.id);
    return {
      id: order.id,
      status: order.status,
      totalCents: order.total_cents,
      customer: { name: order.customer_name, email: maskEmail(order.customer_email) },
      // Quem tem o link do pedido vê só a cidade, nunca o endereço completo.
      shipping: order.shipping_city ? { city: order.shipping_city, state: order.shipping_state } : null,
      items: getItems.all(order.id).map((i) => ({
        productId: i.product_id,
        name: i.product_name,
        unitPriceCents: i.unit_price_cents,
        quantity: i.quantity,
      })),
      payment: payment
        ? {
            id: payment.id,
            status: payment.status,
            gateway: payment.gateway,
            amountCents: payment.amount_cents,
            updatedAt: payment.updated_at,
          }
        : null,
      createdAt: order.created_at,
      updatedAt: order.updated_at,
    };
  }

  return {
    create(input) {
      return this.get(create(input));
    },
    get(id) {
      const order = getOrder.get(id);
      if (!order) throw notFound('Pedido');
      return toView(order);
    },
    getRaw(id) {
      const order = getOrder.get(id);
      if (!order) throw notFound('Pedido');
      return order;
    },
  };
}
