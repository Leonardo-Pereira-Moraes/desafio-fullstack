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
      <header className="topbar">
        <Link to="/" className="brand">
          Grão Certo
        </Link>
        <nav aria-label="Principal">
          <NavLink to="/checkout" className="cart-link">
            Carrinho
            <span className="badge" aria-label={`${count} itens no carrinho`}>
              {count}
            </span>
          </NavLink>
        </nav>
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
