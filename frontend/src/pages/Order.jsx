import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import Steps from '../Steps.jsx';
import { formatPrice } from '../format.js';

const STATUS = {
  PENDING_PAYMENT: { title: 'Aguardando pagamento', tone: 'warn', text: 'Assim que o pagamento for confirmado, atualizamos esta página.' },
  PAID: { title: 'Pagamento aprovado', tone: 'ok', text: 'Obrigado pela compra! Seu pedido foi registrado.' },
  FAILED: { title: 'Pagamento recusado', tone: 'error', text: 'O pagamento não foi aprovado. Você pode tentar novamente.' },
  CANCELLED: { title: 'Pagamento cancelado', tone: 'error', text: 'O pagamento foi cancelado. Seu pedido continua salvo e você pode pagar de novo.' },
};

const GATEWAY_ERROR = {
  title: 'Pagamento não iniciado',
  tone: 'error',
  text: 'Não conseguimos falar com o gateway de pagamento. Nada foi cobrado e você pode tentar novamente.',
};

const ICON_PATHS = {
  ok: 'M14 25l7 7 14-15',
  error: 'M16 16l16 16M32 16L16 32',
  warn: 'M24 13v12l8 5',
};

function ResultIcon({ tone }) {
  return (
    <svg className={`result-icon result-${tone}`} viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="24" r="22" />
      <path d={ICON_PATHS[tone]} />
    </svg>
  );
}

export default function Order() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');
  const [retrying, setRetrying] = useState(false);
  const timer = useRef(null);

  const load = useCallback(async () => {
    try {
      setOrder(await api.getOrder(id));
      setError('');
    } catch (e) {
      setError(e.status === 404 ? 'Pedido não encontrado.' : e.message);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (order?.status !== 'PENDING_PAYMENT') return undefined;
    timer.current = setInterval(load, 3000);
    return () => clearInterval(timer.current);
  }, [order?.status, load]);

  async function retry() {
    setRetrying(true);
    setError('');
    try {
      const payment = await api.startPayment(id, crypto.randomUUID());
      navigate(new URL(payment.checkoutUrl, window.location.origin).pathname);
    } catch (e) {
      setError(e.message);
      setRetrying(false);
    }
  }

  async function continuePayment() {
    try {
      const payment = await api.getPayment(order.payment.id);
      if (payment.checkoutUrl) navigate(new URL(payment.checkoutUrl, window.location.origin).pathname);
    } catch (e) {
      setError(e.message);
    }
  }

  if (error && !order) {
    return (
      <section className="card center">
        <div className="alert alert-error" role="alert">{error}</div>
        <Link className="btn" to="/">Voltar para a loja</Link>
      </section>
    );
  }
  if (!order) return <p className="muted" role="status">Carregando pedido...</p>;

  const info = order.status === 'FAILED' && order.payment?.status === 'ERROR' ? GATEWAY_ERROR : STATUS[order.status];

  return (
    <>
      <Steps current={2} done={order.status === 'PAID'} />
      <section className="card order" aria-labelledby="order-title">
        <div className="result" role="status" aria-live="polite">
          <ResultIcon tone={info.tone} />
          <h1 id="order-title">{info.title}</h1>
          <p className="muted">{info.text}</p>
        </div>

        <h2>Pedido #{order.id.slice(0, 8)}</h2>

        {error && <div className="alert alert-error" role="alert">{error}</div>}

        <ul className="cart-list">
          {order.items.map((i) => (
            <li key={i.productId}>
              <span>
                {i.quantity}× {i.name}
              </span>
              <span>{formatPrice(i.unitPriceCents * i.quantity)}</span>
            </li>
          ))}
        </ul>
        <p className="total">
          Total <strong>{formatPrice(order.totalCents)}</strong>
        </p>
        <p className="muted small">
          {order.customer.name} · {order.customer.email}
            {order.payment && <> · {order.payment.gateway === 'mock' ? 'Pagamento simulado' : 'Pix via Juntos Se Faz'}</>}
        </p>
        {order.shipping && (
          <p className="muted small">
            Entrega em {order.shipping.city} - {order.shipping.state}
          </p>
        )}

        <div className="actions">
          {order.status === 'PENDING_PAYMENT' && order.payment?.status === 'PENDING' && (
            <button className="btn" onClick={continuePayment}>Continuar pagamento</button>
          )}
          {(order.status === 'FAILED' || order.status === 'CANCELLED') && (
            <button className="btn" onClick={retry} disabled={retrying}>
              {retrying ? 'Processando...' : 'Tentar pagar novamente'}
            </button>
          )}
          <Link className="btn btn-secondary" to="/">Continuar comprando</Link>
        </div>
      </section>
    </>
  );
}
