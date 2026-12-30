import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { formatPrice } from '../format.js';

/**
 * TELA DO GATEWAY SIMULADO.
 * Imita o checkout hospedado de um provedor de pagamento. Nenhum dado de cartão
 * é coletado: os botões apenas simulam a decisão e o backend recebe o resultado
 * por webhook assinado.
 */
export default function MockGateway() {
  const { paymentId } = useParams();
  const navigate = useNavigate();
  const [payment, setPayment] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .getPayment(paymentId)
      .then(setPayment)
      .catch((e) => setError(e.message));
  }, [paymentId]);

  async function decide(decision) {
    setBusy(true);
    setError('');
    try {
      const updated = await api.mockDecision(paymentId, decision);
      navigate(`/pedido/${updated.orderId}`);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  if (error && !payment) {
    return (
      <section className="card center">
        <div className="alert alert-error" role="alert">{error}</div>
      </section>
    );
  }
  if (!payment) return <p className="muted" role="status">Carregando checkout...</p>;

  const pending = payment.status === 'PENDING';

  return (
    <section className="card gateway" aria-labelledby="gw-title">
      <p className="tag">Ambiente de simulação</p>
      <h1 id="gw-title">Checkout do gateway (mock)</h1>
      <p className="muted">Nenhuma cobrança real é feita. Escolha o resultado que deseja simular.</p>
      <p className="total">
        Valor <strong>{formatPrice(payment.amountCents)}</strong>
      </p>

      {error && <div className="alert alert-error" role="alert">{error}</div>}

      {pending ? (
        <div className="stack">
          <button className="btn btn-block" disabled={busy} onClick={() => decide('approve')}>
            Simular pagamento aprovado
          </button>
          <button className="btn btn-secondary btn-block" disabled={busy} onClick={() => decide('decline')}>
            Simular pagamento recusado
          </button>
          <button className="btn btn-ghost btn-block" disabled={busy} onClick={() => decide('cancel')}>
            Cancelar pagamento
          </button>
        </div>
      ) : (
        <button className="btn btn-block" onClick={() => navigate(`/pedido/${payment.orderId}`)}>
          Ver pedido
        </button>
      )}
    </section>
  );
}
