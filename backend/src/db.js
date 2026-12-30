import { DatabaseSync } from 'node:sqlite';

class Database extends DatabaseSync {
  transaction(fn) {
    return (...args) => {
      this.exec('BEGIN');
      try {
        const result = fn(...args);
        this.exec('COMMIT');
        return result;
      } catch (err) {
        this.exec('ROLLBACK');
        throw err;
      }
    };
  }
}

const SEED_PRODUCTS = [
  {
    id: 'cafe-bourbon-250',
    name: 'Bourbon Amarelo 250g',
    description: 'Café da Mogiana, notas de caramelo e chocolate ao leite. Torra média.',
    price_cents: 4290,
    image: 'https://images.unsplash.com/photo-1559056199-641a0ac8b55e?w=600',
  },
  {
    id: 'cafe-catuai-250',
    name: 'Catuaí Vermelho 250g',
    description: 'Café do Cerrado Mineiro, acidez cítrica suave e corpo médio. Torra clara.',
    price_cents: 4890,
    image: 'https://images.unsplash.com/photo-1447933601403-0c6688de566e?w=600',
  },
  {
    id: 'cafe-geisha-100',
    name: 'Geisha Especial 100g',
    description: 'Lote limitado. Floral, jasmim e frutas amarelas. Torra clara.',
    price_cents: 8990,
    image: 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=600',
  },
  {
    id: 'kit-v60',
    name: 'Kit Filtrado V60',
    description: 'Coador V60 02, 40 filtros de papel e jarra medidora.',
    price_cents: 12990,
    image: 'https://images.unsplash.com/photo-1771508732063-24f21809d45d?w=600',
  },
];

const SCHEMA = `
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  price_cents INTEGER NOT NULL CHECK (price_cents > 0),
  image TEXT
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  customer_phone TEXT,
  shipping_zip TEXT,
  shipping_street TEXT,
  shipping_number TEXT,
  shipping_complement TEXT,
  shipping_neighborhood TEXT,
  shipping_city TEXT,
  shipping_state TEXT,
  total_cents INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PENDING_PAYMENT','PAID','FAILED','CANCELLED')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id TEXT NOT NULL REFERENCES orders(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  product_name TEXT NOT NULL,
  unit_price_cents INTEGER NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0)
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  gateway TEXT NOT NULL,
  gateway_reference TEXT,
  checkout_url TEXT,
  pix_code TEXT,
  amount_cents INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PENDING','APPROVED','DECLINED','CANCELLED','ERROR')),
  idempotency_key TEXT UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS webhook_events (
  event_id TEXT PRIMARY KEY,
  received_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

function addMissingColumns(db, table, columns) {
  const existing = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  for (const column of columns) {
    if (!existing.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} TEXT`);
  }
}

export function createDb(file = ':memory:') {
  const db = new Database(file);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(SCHEMA);

  // Atualiza bancos criados por versões anteriores do projeto.
  addMissingColumns(db, 'payments', ['pix_code']);
  addMissingColumns(db, 'orders', [
    'shipping_zip',
    'shipping_street',
    'shipping_number',
    'shipping_complement',
    'shipping_neighborhood',
    'shipping_city',
    'shipping_state',
  ]);

  // Mantém o catálogo igual ao SEED_PRODUCTS, inclusive em bancos já criados.
  const saveProduct = db.prepare(
    `INSERT INTO products (id, name, description, price_cents, image)
     VALUES (@id, @name, @description, @price_cents, @image)
     ON CONFLICT (id) DO UPDATE SET
       name = excluded.name,
       description = excluded.description,
       price_cents = excluded.price_cents,
       image = excluded.image`,
  );
  db.transaction(() => SEED_PRODUCTS.forEach((product) => saveProduct.run(product)))();
  return db;
}
