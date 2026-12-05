CREATE TABLE IF NOT EXISTS tcg (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  slug VARCHAR(100) NOT NULL UNIQUE,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS card_sets (
  id SERIAL PRIMARY KEY,
  tcg_id INTEGER NOT NULL REFERENCES tcg(id) ON DELETE CASCADE,
  code VARCHAR(20),
  name VARCHAR(150) NOT NULL,
  release_date DATE,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (tcg_id, code)
);

CREATE TABLE IF NOT EXISTS cards (
  id SERIAL PRIMARY KEY,
  tcg_id INTEGER NOT NULL REFERENCES tcg(id) ON DELETE CASCADE,
  set_id INTEGER REFERENCES card_sets(id) ON DELETE SET NULL,
  scryfall_id VARCHAR(255),
  name VARCHAR(200) NOT NULL,
  set_name VARCHAR(200),
  rarity VARCHAR(50),
  collector_number VARCHAR(50),
  card_type VARCHAR(200),
  language VARCHAR(20) DEFAULT 'en',
  image_url TEXT,
  image_small_url TEXT,
  mana_cost VARCHAR(100),
  oracle_text TEXT,
  price_reference NUMERIC(10,2),
  stock INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (tcg_id, scryfall_id)
);

CREATE TABLE IF NOT EXISTS products (
  id SERIAL PRIMARY KEY,
  tcg_id INTEGER NOT NULL REFERENCES tcg(id) ON DELETE CASCADE,
  name VARCHAR(200) NOT NULL,
  category VARCHAR(50) NOT NULL,
  product_type VARCHAR(50) NOT NULL,
  description TEXT,
  unit_price NUMERIC(10,2) NOT NULL,
  stock INTEGER NOT NULL DEFAULT 0,
  brand VARCHAR(100),
  edition VARCHAR(100),
  image_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS inventory (
  id SERIAL PRIMARY KEY,
  tcg_id INTEGER NOT NULL REFERENCES tcg(id) ON DELETE CASCADE,
  card_id INTEGER REFERENCES cards(id) ON DELETE CASCADE,
  product_id INTEGER REFERENCES products(id) ON DELETE CASCADE,
  sku VARCHAR(120) UNIQUE,
  item_type VARCHAR(20) NOT NULL CHECK (item_type IN ('card', 'sealed_product')),
  stock_quantity INTEGER NOT NULL DEFAULT 0,
  min_stock INTEGER NOT NULL DEFAULT 0,
  location VARCHAR(100),
  last_updated TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (
    (item_type = 'card' AND card_id IS NOT NULL) OR
    (item_type = 'sealed_product' AND product_id IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS employees (
  id SERIAL PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  role VARCHAR(100) NOT NULL DEFAULT 'employee',
  email VARCHAR(150),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS customers (
  id SERIAL PRIMARY KEY,
  username VARCHAR(100) UNIQUE,
  password VARCHAR(255) NOT NULL DEFAULT 'cliente1234',
  full_name VARCHAR(150) NOT NULL,
  email VARCHAR(150),
  phone VARCHAR(50),
  role VARCHAR(50) NOT NULL DEFAULT 'cliente',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sales (
  id SERIAL PRIMARY KEY,
  employee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
  customer_name VARCHAR(150) NOT NULL DEFAULT 'Cliente',
  sale_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  total_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  currency VARCHAR(10) NOT NULL DEFAULT 'USD',
  payment_method VARCHAR(50) NOT NULL DEFAULT 'efectivo',
  payment_code VARCHAR(20),
  status VARCHAR(50) NOT NULL DEFAULT 'completed',
  notes TEXT
);

CREATE TABLE IF NOT EXISTS sale_items (
  id SERIAL PRIMARY KEY,
  sale_id INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  item_name VARCHAR(200) NOT NULL,
  item_type VARCHAR(30) NOT NULL DEFAULT 'card',
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(10,2) NOT NULL,
  subtotal NUMERIC(10,2) NOT NULL,
  currency VARCHAR(10) NOT NULL DEFAULT 'USD'
);

CREATE TABLE IF NOT EXISTS apartados (
  id SERIAL PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  employee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'pending_payment' CHECK (status IN ('active', 'pending_payment', 'paid', 'cancelled')),
  reserved_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  due_date TIMESTAMP,
  total_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  notes TEXT
);

CREATE TABLE IF NOT EXISTS apartado_items (
  id SERIAL PRIMARY KEY,
  apartado_id INTEGER NOT NULL REFERENCES apartados(id) ON DELETE CASCADE,
  inventory_id INTEGER,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(10,2) NOT NULL,
  subtotal NUMERIC(10,2) NOT NULL,
  item_type VARCHAR(20) NOT NULL CHECK (item_type IN ('card', 'sealed_product'))
);

CREATE TABLE IF NOT EXISTS calendar_events (
  id SERIAL PRIMARY KEY,
  day_of_week VARCHAR(10) NOT NULL,
  title VARCHAR(200) NOT NULL,
  subtitle VARCHAR(200),
  event_time VARCHAR(50),
  tcg_name VARCHAR(80),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS inventory_cards (
  id SERIAL PRIMARY KEY,
  quantity INTEGER NOT NULL DEFAULT 1,
  card_name VARCHAR(200) NOT NULL,
  expansion VARCHAR(120),
  series VARCHAR(120),
  is_foil BOOLEAN NOT NULL DEFAULT false,
  tcg VARCHAR(50) DEFAULT 'Magic',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS magic_cards (
  id BIGSERIAL PRIMARY KEY,
  tcg VARCHAR(30) NOT NULL,
  external_id VARCHAR(100) NOT NULL,
  name VARCHAR(255) NOT NULL,
  card_name VARCHAR(255),
  set_code VARCHAR(20),
  expansion VARCHAR(20),
  set_name VARCHAR(255),
  collector_number VARCHAR(50),
  series VARCHAR(50),
  rarity VARCHAR(50),
  mana_cost VARCHAR(255),
  type_line TEXT,
  oracle_text TEXT,
  power VARCHAR(20),
  toughness VARCHAR(20),
  colors JSONB,
  color_identity JSONB,
  keywords JSONB,
  image_url TEXT,
  image_small_url TEXT,
  image_normal_url TEXT,
  image_large_url TEXT,
  scryfall_uri TEXT,
  released_at DATE,
  market_price DECIMAL(12,2),
  foil_price DECIMAL(12,2),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(tcg, external_id)
);

CREATE TABLE IF NOT EXISTS one_piece_inventory_cards (
  id SERIAL PRIMARY KEY,
  quantity INTEGER NOT NULL DEFAULT 1,
  name VARCHAR(200) NOT NULL,
  expansion VARCHAR(80) NOT NULL,
  series VARCHAR(80) NOT NULL,
  rarity VARCHAR(20),
  card_code VARCHAR(30),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sealed_products (
  id SERIAL PRIMARY KEY,
  name VARCHAR(200) NOT NULL,
  category VARCHAR(80) NOT NULL DEFAULT 'sealed_product',
  description TEXT,
  price NUMERIC(10,2) NOT NULL DEFAULT 0,
  stock INTEGER NOT NULL DEFAULT 0,
  image_url TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username VARCHAR(100) NOT NULL UNIQUE,
  password VARCHAR(255) NOT NULL,
  full_name VARCHAR(150) NOT NULL DEFAULT 'Administrador',
  role VARCHAR(50) NOT NULL DEFAULT 'cliente',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_cards_tcg_name ON cards (tcg_id, name);
CREATE INDEX IF NOT EXISTS idx_inventory_tcg ON inventory (tcg_id, item_type);
CREATE INDEX IF NOT EXISTS idx_sales_date ON sales (sale_date);
CREATE INDEX IF NOT EXISTS idx_apartados_status ON apartados (status);

INSERT INTO tcg (name, slug, description)
VALUES
  ('Magic', 'magic', 'Magic: The Gathering')
ON CONFLICT (slug) DO NOTHING;

INSERT INTO tcg (name, slug, description)
VALUES
  ('Pokemon', 'pokemon', 'Pokemon TCG')
ON CONFLICT (slug) DO NOTHING;

INSERT INTO tcg (name, slug, description)
VALUES
  ('One Piece', 'one-piece', 'One Piece TCG')
ON CONFLICT (slug) DO NOTHING;

INSERT INTO tcg (name, slug, description)
VALUES
  ('Gundam', 'gundam', 'Gundam TCG')
ON CONFLICT (slug) DO NOTHING;

INSERT INTO users (username, password, full_name, role)
VALUES
  ('admin', 'admin1234', 'Administrador', 'admin'),
  ('cliente', 'cliente1234', 'Cliente Portal', 'cliente')
ON CONFLICT (username) DO NOTHING;
