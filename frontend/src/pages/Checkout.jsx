import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api.js';
import { useCart } from '../cart.jsx';
import { formatPhone, formatPrice } from '../format.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function validate(form) {
  const errors = {};
  if (form.name.trim().length < 2) errors.name = 'Informe seu nome completo';
  if (!EMAIL_RE.test(form.email.trim())) errors.email = 'Informe um e-mail válido';
  const digits = form.phone.replace(/\D/g, '');
  if (digits && digits.length !== 10 && digits.length !== 11) errors.phone = 'Telefone deve ter 10 ou 11 dígitos';
  return errors;
}

export default function Checkout() {
  const { items, total, setQuantity, clear } = useCart();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', phone: '' });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState('');

  // Última tentativa de envio: { signature, orderId, key }.
  // Se nada mudou, tentar de novo reaproveita o pedido e a chave de idempotência.
  // Se o carrinho ou os dados mudaram, é outra compra: cria um novo pedido.
  const attemptRef = useRef(null);

  const update = (field) => (e) => {
    const value = field === 'phone' ? formatPhone(e.target.value) : e.target.value;
    setForm((f) => ({ ...f, [field]: value }));
    if (errors[field]) setErrors((er) => ({ ...er, [field]: undefined }));
  };

  async function onSubmit(e) {
    e.preventDefault();
    setServerError('');
    const found = validate(form);
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSubmitting(true);
    try {
      const payload = {
        customer: { name: form.name.trim(), email: form.email.trim(), phone: form.phone },
        items: items.map((i) => ({ productId: i.product.id, quantity: i.quantity })),
      };
      const signature = JSON.stringify(payload);
      if (attemptRef.current?.signature !== signature) {
        const order = await api.createOrder(payload);
        attemptRef.current = { signature, orderId: order.id, key: crypto.randomUUID() };
      }
      const payment = await api.startPayment(attemptRef.current.orderId, attemptRef.current.key);
      clear();
      const target = new URL(payment.checkoutUrl, window.location.origin);
      if (target.origin === window.location.origin) navigate(target.pathname);
      else window.location.assign(target.href); // gateway real: checkout hospedado externo
    } catch (err) {
      if (err instanceof ApiError && err.details.length > 0) {
        const fieldErrors = {};
        err.details.forEach((d) => {
          const key = d.field.replace('customer.', '');
          fieldErrors[key] = d.message;
        });
        setErrors(fieldErrors);
      }
      setServerError(err.message);
      setSubmitting(false);
    }
  }

  if (items.length === 0 && !submitting) {
    return (
      <section className="card center">
        <h1>Seu carrinho está vazio</h1>
        <p className="muted">Escolha um café para começar.</p>
        <Link className="btn" to="/">
          Ver produtos
        </Link>
      </section>
    );
  }

  return (
    <div className="checkout">
      <section className="card" aria-labelledby="cart-title">
        <h1 id="cart-title">Seu carrinho</h1>
        <ul className="cart-list">
          {items.map(({ product, quantity }) => (
            <li key={product.id}>
              <div>
                <strong>{product.name}</strong>
                <div className="muted">{formatPrice(product.priceCents)} cada</div>
              </div>
              <div className="qty">
                <button type="button" className="btn-icon" aria-label={`Diminuir ${product.name}`} disabled={submitting} onClick={() => setQuantity(product.id, quantity - 1)}>
                  −
                </button>
                <span aria-live="polite">{quantity}</span>
                <button type="button" className="btn-icon" aria-label={`Aumentar ${product.name}`} disabled={submitting || quantity >= 10} onClick={() => setQuantity(product.id, quantity + 1)}>
                  +
                </button>
              </div>
            </li>
          ))}
        </ul>
        <p className="total">
          Total <strong>{formatPrice(total)}</strong>
        </p>
      </section>

      <form className="card" onSubmit={onSubmit} noValidate aria-labelledby="form-title">
        <h2 id="form-title">Seus dados</h2>

        <Field label="Nome completo" error={errors.name}>
          <input value={form.name} onChange={update('name')} autoComplete="name" aria-invalid={!!errors.name} disabled={submitting} />
        </Field>
        <Field label="E-mail" error={errors.email}>
          <input type="email" value={form.email} onChange={update('email')} autoComplete="email" aria-invalid={!!errors.email} disabled={submitting} />
        </Field>
        <Field label="Telefone (opcional)" error={errors.phone}>
          <input inputMode="tel" value={form.phone} onChange={update('phone')} autoComplete="tel" placeholder="(64) 99999-0000" aria-invalid={!!errors.phone} disabled={submitting} />
        </Field>

        {serverError && (
          <div className="alert alert-error" role="alert">
            {serverError}
          </div>
        )}

        <button className="btn btn-block" type="submit" disabled={submitting}>
          {submitting ? 'Processando...' : `Pagar ${formatPrice(total)}`}
        </button>
        <p className="muted small">Você será levado à tela de pagamento. É um ambiente de testes, nada é cobrado.</p>
      </form>
    </div>
  );
}

function Field({ label, error, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {error && <span className="field-error" role="alert">{error}</span>}
    </label>
  );
}
