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
  full_name VARCHAR(150) NOT NULL,
  email VARCHAR(150),
  phone VARCHAR(50),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sales (
  id SERIAL PRIMARY KEY,
  employee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
  sale_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  total_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  payment_method VARCHAR(50),
  status VARCHAR(50) NOT NULL DEFAULT 'completed',
  notes TEXT
);

CREATE TABLE IF NOT EXISTS sale_items (
  id SERIAL PRIMARY KEY,
  sale_id INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  inventory_id INTEGER NOT NULL REFERENCES inventory(id) ON DELETE RESTRICT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(10,2) NOT NULL,
  subtotal NUMERIC(10,2) NOT NULL,
  item_type VARCHAR(20) NOT NULL CHECK (item_type IN ('card', 'sealed_product'))
);

CREATE TABLE IF NOT EXISTS apartados (
  id SERIAL PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  employee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paid', 'cancelled')),
  reserved_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  due_date TIMESTAMP,
  total_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  notes TEXT
);

CREATE TABLE IF NOT EXISTS apartado_items (
  id SERIAL PRIMARY KEY,
  apartado_id INTEGER NOT NULL REFERENCES apartados(id) ON DELETE CASCADE,
  inventory_id INTEGER NOT NULL REFERENCES inventory(id) ON DELETE RESTRICT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(10,2) NOT NULL,
  subtotal NUMERIC(10,2) NOT NULL,
  item_type VARCHAR(20) NOT NULL CHECK (item_type IN ('card', 'sealed_product'))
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



select * from one_piece_inventory_cards


select * from magic_cards 


select * from users
select * from op_cards


select * from  apartados
select * from apartado_items


ALTER TABLE apartados ADD column item_id int




CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username VARCHAR(100) NOT NULL UNIQUE,
  password VARCHAR(255) NOT NULL,
  full_name VARCHAR(150) NOT NULL DEFAULT 'Administrador',
  role VARCHAR(50) NOT NULL DEFAULT 'admin',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO users (username, password, full_name, role)
VALUES ('admin', 'admin1234', 'Administrador', 'admin')
ON CONFLICT (username) DO NOTHING;

