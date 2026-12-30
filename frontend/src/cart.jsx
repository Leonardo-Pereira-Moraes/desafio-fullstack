import { createContext, useContext, useEffect, useMemo, useState } from 'react';

const CartContext = createContext(null);
const KEY = 'graocerto.cart';
export const MAX_QUANTITY = 10;

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? [];
  } catch {
    return [];
  }
}

export function CartProvider({ children }) {
  const [items, setItems] = useState(load);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(items));
    } catch {
      /* armazenamento indisponível: o carrinho segue em memória */
    }
  }, [items]);

  const value = useMemo(
    () => ({
      items,
      count: items.reduce((n, i) => n + i.quantity, 0),
      total: items.reduce((n, i) => n + i.quantity * i.product.priceCents, 0),
      add(product) {
        setItems((prev) => {
          const found = prev.find((i) => i.product.id === product.id);
          if (found) {
            return prev.map((i) => (i.product.id === product.id ? { ...i, quantity: Math.min(MAX_QUANTITY, i.quantity + 1) } : i));
          }
          return [...prev, { product, quantity: 1 }];
        });
      },
      setQuantity(id, quantity) {
        setItems((prev) =>
          quantity < 1
            ? prev.filter((i) => i.product.id !== id)
            : prev.map((i) => (i.product.id === id ? { ...i, quantity: Math.min(MAX_QUANTITY, quantity) } : i)),
        );
      },
      clear: () => setItems([]),
    }),
    [items],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export const useCart = () => useContext(CartContext);
