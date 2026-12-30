import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useCart } from '../cart.jsx';
import { formatPrice } from '../format.js';

export default function Home() {
  const { add, items } = useCart();
  const [state, setState] = useState({ status: 'loading', products: [], error: '' });
  const [justAdded, setJustAdded] = useState('');

  const load = useCallback(() => {
    api
      .products()
      .then((products) => setState({ status: 'ready', products, error: '' }))
      .catch((e) => setState({ status: 'error', products: [], error: e.message }));
  }, []);

  useEffect(load, [load]);

  function retry() {
    setState((s) => ({ ...s, status: 'loading' }));
    load();
  }

  const inCart = (id) => items.find((i) => i.product.id === id)?.quantity ?? 0;

  function handleAdd(product) {
    add(product);
    setJustAdded(`${product.name} adicionado ao carrinho`);
  }

  return (
    <>
      <section className="hero">
        <h1>Cafés especiais, direto do produtor.</h1>
        <p>Torra fresca, grãos selecionados e entrega para todo o Brasil.</p>
      </section>

      <p className="sr-only" role="status" aria-live="polite">
        {justAdded}
      </p>

      {state.status === 'loading' && <p className="muted" role="status">Carregando produtos...</p>}

      {state.status === 'error' && (
        <div className="alert alert-error" role="alert">
          <p>{state.error}</p>
          <button className="btn btn-secondary" onClick={retry}>
            Tentar novamente
          </button>
        </div>
      )}

      {state.status === 'ready' && (
        <ul className="grid" aria-label="Produtos">
          {state.products.map((p) => (
            <li key={p.id} className="card product">
              <img src={p.image} alt={p.name} loading="lazy" />
              <div className="product-body">
                <h2>{p.name}</h2>
                <p className="muted">{p.description}</p>
                <div className="product-footer">
                  <strong className="price">{formatPrice(p.priceCents)}</strong>
                  <button className="btn" onClick={() => handleAdd(p)}>
                    Adicionar{inCart(p.id) ? ` (${inCart(p.id)})` : ''}
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {items.length > 0 && (
        <div className="sticky-cta">
          <Link className="btn btn-block" to="/checkout">
            Ver carrinho e finalizar
          </Link>
        </div>
      )}
    </>
  );
}
