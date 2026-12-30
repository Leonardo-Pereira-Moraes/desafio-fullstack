import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api.js';
import Steps from '../Steps.jsx';
import { MAX_QUANTITY, useCart } from '../cart.jsx';
import { formatPhone, formatPrice, formatZip } from '../format.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const STATES = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');

const EMPTY_FORM = {
  name: '',
  email: '',
  phone: '',
  zip: '',
  street: '',
  number: '',
  complement: '',
  neighborhood: '',
  city: '',
  state: '',
};

const FORMATTERS = { phone: formatPhone, zip: formatZip };

function validate(form) {
  const errors = {};
  if (form.name.trim().length < 2) errors.name = 'Informe seu nome completo';
  if (!EMAIL_RE.test(form.email.trim())) errors.email = 'Informe um e-mail válido';
  const digits = form.phone.replace(/\D/g, '');
  if (digits && digits.length !== 10 && digits.length !== 11) errors.phone = 'Telefone deve ter 10 ou 11 dígitos';
  if (form.zip.replace(/\D/g, '').length !== 8) errors.zip = 'CEP deve ter 8 dígitos';
  if (!form.street.trim()) errors.street = 'Informe a rua';
  if (!form.number.trim()) errors.number = 'Informe o número';
  if (!form.neighborhood.trim()) errors.neighborhood = 'Informe o bairro';
  if (!form.city.trim()) errors.city = 'Informe a cidade';
  if (!form.state) errors.state = 'Selecione o estado';
  return errors;
}

export default function Checkout() {
  const { items, total, setQuantity, clear } = useCart();
  const navigate = useNavigate();
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState('');

  // Tentar de novo reaproveita o pedido, a não ser que o carrinho ou os dados tenham mudado.
  const attemptRef = useRef(null);

  const update = (field) => (e) => {
    const format = FORMATTERS[field];
    const value = format ? format(e.target.value) : e.target.value;
    setForm((f) => ({ ...f, [field]: value }));
    if (errors[field]) setErrors((er) => ({ ...er, [field]: undefined }));
  };

  async function onSubmit(e) {
    e.preventDefault();
    setServerError('');
    const found = validate(form);
    setErrors(found);
    const [firstInvalid] = Object.keys(found);
    if (firstInvalid) {
      e.currentTarget.elements[firstInvalid].focus();
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        customer: { name: form.name.trim(), email: form.email.trim(), phone: form.phone },
        address: {
          zip: form.zip,
          street: form.street.trim(),
          number: form.number.trim(),
          complement: form.complement.trim(),
          neighborhood: form.neighborhood.trim(),
          city: form.city.trim(),
          state: form.state,
        },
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
      else window.location.assign(target.href);
    } catch (err) {
      if (err instanceof ApiError && err.details.length > 0) {
        const fieldErrors = {};
        err.details.forEach((d) => {
          const key = d.field.replace(/^(customer|address)\./, '');
          fieldErrors[key] = d.message;
        });
        setErrors(fieldErrors);
      }
      setServerError(err.message);
      setSubmitting(false);
    }
  }

  const input = (field) => ({
    name: field,
    value: form[field],
    onChange: update(field),
    'aria-invalid': !!errors[field],
    disabled: submitting,
  });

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
    <>
      <Steps current={1} />
      <div className="checkout">
        <section className="card cart-summary" aria-labelledby="cart-title">
          <h1 id="cart-title">Seu carrinho</h1>
          <ul className="cart-list">
            {items.map(({ product, quantity }) => (
              <li key={product.id}>
                <img className="cart-photo" src={product.image} alt="" />
                <div className="cart-info">
                  <strong>{product.name}</strong>
                  <div className="muted">{formatPrice(product.priceCents)} cada</div>
                </div>
                <div className="qty">
                  <button type="button" className="btn-icon" aria-label={`Diminuir ${product.name}`} disabled={submitting} onClick={() => setQuantity(product.id, quantity - 1)}>
                    −
                  </button>
                  <span aria-live="polite">{quantity}</span>
                  <button type="button" className="btn-icon" aria-label={`Aumentar ${product.name}`} disabled={submitting || quantity >= MAX_QUANTITY} onClick={() => setQuantity(product.id, quantity + 1)}>
                    +
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <p className="shipping">
            Entrega <span>Grátis</span>
          </p>
          <p className="total">
            Total <strong>{formatPrice(total)}</strong>
          </p>
        </section>

        <form className="card" onSubmit={onSubmit} noValidate aria-labelledby="form-title">
          <h2 id="form-title">Seus dados</h2>

          <Field label="Nome completo" error={errors.name}>
            <input {...input('name')} autoComplete="name" />
          </Field>
          <Field label="E-mail" error={errors.email}>
            <input {...input('email')} type="email" autoComplete="email" />
          </Field>
          <Field label="Telefone (opcional)" error={errors.phone}>
            <input {...input('phone')} inputMode="tel" autoComplete="tel" placeholder="(64) 99999-0000" />
          </Field>

          <h2 className="form-section">Endereço de entrega</h2>
          <div className="form-grid">
            <Field label="CEP" error={errors.zip} wide>
              <input {...input('zip')} inputMode="numeric" autoComplete="postal-code" placeholder="00000-000" />
            </Field>
            <Field label="Rua" error={errors.street} wide>
              <input {...input('street')} autoComplete="address-line1" maxLength={120} />
            </Field>
            <Field label="Número" error={errors.number}>
              <input {...input('number')} maxLength={10} />
            </Field>
            <Field label="Complemento" error={errors.complement}>
              <input {...input('complement')} autoComplete="address-line2" maxLength={60} placeholder="Opcional" />
            </Field>
            <Field label="Bairro" error={errors.neighborhood} wide>
              <input {...input('neighborhood')} autoComplete="address-level3" maxLength={80} />
            </Field>
            <Field label="Cidade" error={errors.city}>
              <input {...input('city')} autoComplete="address-level2" maxLength={80} />
            </Field>
            <Field label="Estado" error={errors.state}>
              <select {...input('state')} autoComplete="address-level1">
                <option value="">Selecione</option>
                {STATES.map((uf) => (
                  <option key={uf}>{uf}</option>
                ))}
              </select>
            </Field>
          </div>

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
    </>
  );
}

function Field({ label, error, wide, children }) {
  return (
    <label className={wide ? 'field field-wide' : 'field'}>
      <span>{label}</span>
      {children}
      {error && <span className="field-error" role="alert">{error}</span>}
    </label>
  );
}
