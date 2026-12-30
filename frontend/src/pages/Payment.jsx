import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { formatPrice } from '../format.js';

/**
 * Pagamento por Pix na gateway Juntos Se Faz (ambiente de testes).
 * O código não pode ser pago de verdade, então os botões fazem o papel do banco
 * do cliente: nosso backend pede o resultado à gateway e só depois muda o pedido.
 */
export default function Payment() {
  const { paymentId } = useParams();
  const navigate = useNavigate();
  const [payment, setPayment] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copyMessage, setCopyMessage] = useState('');

  const load = useCallback(async () => {
    try {
      setPayment(await api.getPayment(paymentId));
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, [paymentId]);

  useEffect(() => {
    load();
  }, [load]);

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(payment.pixCode);
      setCopyMessage('Código copiado!');
    } catch {
      setCopyMessage('Não foi possível copiar. Selecione o código e copie manualmente.');
    }
  }

  async function decide(decision) {
    setBusy(true);
    setError('');
    try {
      const updated = await api.sandboxDecision(paymentId, decision);
      navigate(`/pedido/${updated.orderId}`);
    } catch (e) {
      // 409: o pagamento já foi finalizado (em outra aba, por exemplo). Mostra o estado atual.
      if (e.status === 409) await load();
      else setError(e.message);
      setBusy(false);
    }
  }

  if (!payment && error) {
    return (
      <section className="card center">
        <div className="alert alert-error" role="alert">{error}</div>
        <div className="actions actions-center">
          <button className="btn" onClick={load}>Tentar novamente</button>
          <Link className="btn btn-secondary" to="/">Voltar para a loja</Link>
        </div>
      </section>
    );
  }
  if (!payment) return <p className="muted" role="status">Carregando pagamento...</p>;

  if (payment.status !== 'PENDING') {
    return (
      <section className="card gateway center">
        <h1>Este pagamento já foi finalizado</h1>
        <p className="muted">Veja o resultado na página do pedido.</p>
        <Link className="btn" to={`/pedido/${payment.orderId}`}>Ver pedido</Link>
      </section>
    );
  }

  return (
    <section className="card gateway" aria-labelledby="pix-title">
      <p className="tag">Ambiente de testes</p>
      <h1 id="pix-title">Pague com Pix</h1>
      <p className="total">
        Valor <strong>{formatPrice(payment.amountCents)}</strong>
      </p>

      {payment.pixCode && (
        <div className="pix">
          <label className="field">
            <span>Pix copia e cola</span>
            <input readOnly value={payment.pixCode} onFocus={(e) => e.target.select()} />
          </label>
          <button type="button" className="btn btn-secondary btn-block" onClick={copyCode}>
            Copiar código
          </button>
          <p className="small pix-message" role="status">{copyMessage}</p>
        </div>
      )}

      {error && <div className="alert alert-error" role="alert">{error}</div>}

      <div className="simulation">
        <h2>Simular resultado</h2>
        <p className="muted small">
          Este código é fictício e não pode ser pago. Escolha o que a gateway deve responder.
        </p>
        <div className="stack">
          <button className="btn btn-block" disabled={busy} onClick={() => decide('approve')}>
            {busy ? 'Processando...' : 'Aprovar pagamento'}
          </button>
          <button className="btn btn-secondary btn-block" disabled={busy} onClick={() => decide('decline')}>
            Recusar pagamento
          </button>
          <button className="btn btn-ghost btn-block" disabled={busy} onClick={() => decide('cancel')}>
            Cancelar pagamento
          </button>
        </div>
      </div>
    </section>
  );
}
