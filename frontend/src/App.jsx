import { Link, NavLink, Route, Routes } from 'react-router-dom';
import { useCart } from './cart.jsx';
import Home from './pages/Home.jsx';
import Checkout from './pages/Checkout.jsx';
import Order from './pages/Order.jsx';
import Payment from './pages/Payment.jsx';
import MockGateway from './pages/MockGateway.jsx';

export default function App() {
  const { count } = useCart();
  return (
    <>
      <p className="promo">Entrega grátis para todo o Brasil</p>
      <header className="topbar">
        <div className="topbar-inner">
          <Link to="/" className="brand">
            <img src="/favicon.svg" alt="" />
            <span>
              Grão Certo
              <small>Cafés especiais</small>
            </span>
          </Link>
          <nav aria-label="Principal">
            <NavLink to="/" end className="nav-link">
              Loja
            </NavLink>
            <NavLink to="/checkout" className="cart-link">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 4h2l2.4 11h10.2L20 7H6" />
                <circle cx="9" cy="19.5" r="1.4" />
                <circle cx="16.5" cy="19.5" r="1.4" />
              </svg>
              Carrinho
              <span className="badge" aria-label={`${count} itens no carrinho`}>
                {count}
              </span>
            </NavLink>
          </nav>
        </div>
      </header>
      <main className="container">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/checkout" element={<Checkout />} />
          <Route path="/pedido/:id" element={<Order />} />
          <Route path="/pagamento/:paymentId" element={<Payment />} />
          <Route path="/mock-gateway/:paymentId" element={<MockGateway />} />
          <Route
            path="*"
            element={
              <section className="card center">
                <h1>Página não encontrada</h1>
                <Link className="btn" to="/">
                  Voltar para a loja
                </Link>
              </section>
            }
          />
        </Routes>
      </main>
      <footer className="footer">Projeto de desafio técnico. Os pagamentos são simulados, nenhuma cobrança real é feita.</footer>
    </>
  );
}
