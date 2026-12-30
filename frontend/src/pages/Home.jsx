import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { MAX_QUANTITY, useCart } from '../cart.jsx';
import { formatPrice } from '../format.js';

const HERO_IMAGE = 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?w=1400';

export default function Home() {
  const { add, items } = useCart();
  const [state, setState] = useState({ status: 'loading', products: [], error: '' });
  const [notice, setNotice] = useState(null);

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

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(null), 2500);
    return () => clearTimeout(timer);
  }, [notice]);

  const inCart = (id) => items.find((i) => i.product.id === id)?.quantity ?? 0;

  function handleAdd(product) {
    if (inCart(product.id) >= MAX_QUANTITY) {
      setNotice({ text: `Limite de ${MAX_QUANTITY} unidades de ${product.name}` });
      return;
    }
    add(product);
    setNotice({ text: `${product.name} adicionado ao carrinho` });
  }

  return (
    <>
      <section className="hero">
        <img className="hero-photo" src={HERO_IMAGE} alt="" />
        <div className="hero-text">
          <h1>Cafés especiais, direto do produtor.</h1>
          <p>Torra fresca, grãos selecionados e entrega grátis para todo o Brasil.</p>
          <a className="btn" href="#produtos">
            Ver cafés
          </a>
        </div>
      </section>

      <h2 id="produtos" className="section-title">
        Nossos produtos
      </h2>

      <div className="toast-area" role="status" aria-live="polite">
        {notice && <p className="toast">{notice.text}</p>}
      </div>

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
        <ul className="grid" aria-labelledby="produtos">
          {state.products.map((p) => (
            <li key={p.id} className="card product">
              <img src={p.image} alt={p.name} loading="lazy" />
              <div className="product-body">
                <h3>{p.name}</h3>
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
