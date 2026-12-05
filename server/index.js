import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import pg from 'pg'
import { getCatalogData } from './data.js'
import magicService from './services/magicService.js'
import clientMagicService from './services/clientMagicService.js'
import onePieceService from './services/onePieceService.js'
import clientOnePieceService from './services/clientOnePieceService.js'
import banxicoService from './services/banxicoService.js'
import createOnePieceClientRoutes from './routes/onePieceClientRoutes.js'
import { MagicCardScanResolver } from './services/cardScanResolver.js'

const { Pool } = pg
const app = express()
const port = Number(process.env.PORT || 4100)
const activeUserSessions = new Map()

app.use(cors({ origin: true, credentials: true }))
app.use(express.json())

const fallbackData = getCatalogData()
let inMemoryInventory = [...fallbackData.inventory]
let inMemorySales = [...fallbackData.sales]

const pool = process.env.DATABASE_URL
  ? new Pool({ connectionString: process.env.DATABASE_URL })
  : null

const magicCardScanResolver = new MagicCardScanResolver(pool)

const logClientInventoryRequest = (label, rows = []) => {
  const details = (rows || [])
    .map((row) => {
      const name = String(row?.card_name || row?.name || '').trim()
      const expansion = String(row?.expansion || '').trim()
      const series = String(row?.series || '').trim()
      const rarity = String(row?.rarity || '').trim()
      const code = String(row?.card_code || '').trim()
      return { name, expansion, series, rarity, code }
    })
    .filter((row) => row.name || row.expansion || row.series || row.rarity || row.code)

  console.log(`[CLIENT:${label}] GET /api/client/${label.toLowerCase()} -> ${details.length} cartas: ${details.length ? JSON.stringify(details) : 'sin datos'}`)
}

const normalizeRole = (role) => {
  const value = String(role || '').trim().toLowerCase()
  if (value === 'admin') return 'admin'
  if (value === 'cliente' || value === 'client') return 'cliente'
  return 'cliente'
}

const getInventoryTableForTcg = (tcg = 'Magic') => {
  const normalized = String(tcg || 'Magic').trim().toLowerCase()
  return normalized === 'one piece' || normalized === 'one_piece' ? 'one_piece_inventory_cards' : 'inventory_cards'
}

const getInventoryCardMatchQuery = (tcg = 'Magic') => {
  const normalized = String(tcg || 'Magic').trim().toLowerCase()
  return normalized === 'one piece' || normalized === 'one_piece' ? 'name' : 'card_name'
}

const normalizeMagicExpansionValue = (value = '') => {
  const raw = String(value || '').trim()
  if (!raw) return ''

  const cleaned = raw
    .replace(/\s+/g, ' ')
    .replace(/[^a-zA-Z0-9]/g, '')
    .trim()

  return cleaned ? cleaned.toUpperCase() : ''
}

const normalizeMagicLookupText = (value = '') => String(value || '')
  .trim()
  .toLowerCase()
  .replace(/\s*\([^)]*\)/g, ' ')
  .replace(/[^a-z0-9]+/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()

const normalizeMagicSetLookupText = (value = '') => normalizeMagicLookupText(String(value || '')
  .replace(/\*F\*/gi, '')
  .replace(/\s*foil\s*/gi, ''))

const resolveClientMagicCardMatch = async (inventoryRow = {}) => {
  if (!pool) {
    return null
  }

  const name = String(inventoryRow?.card_name || inventoryRow?.name || '').trim()
  if (!name) {
    return null
  }

  const clientCards = await clientMagicService.fetchMagicCardsFromDb(pool, name)
  const series = String(inventoryRow?.series || inventoryRow?.expansion || '').trim()
  const normalizedName = normalizeMagicLookupText(name)

  return clientCards.find((card) => {
    const cardName = normalizeMagicLookupText(card?.name || '')
    const cardSet = normalizeMagicSetLookupText(card?.set_name || card?.set || '')
    const targetSet = normalizeMagicSetLookupText(series)
    return cardName === normalizedName && (!targetSet || cardSet === targetSet)
  }) || clientCards.find((card) => normalizeMagicLookupText(card?.name || '') === normalizedName) || null
}

const resolveInventoryMagicExpansion = async (cardName = '', rawExpansion = '', rawSeries = '') => {
  const fallbackValue = String(rawExpansion || rawSeries || '').trim()
  if (!fallbackValue || !pool) {
    return fallbackValue
  }

  try {
    const normalized = normalizeMagicExpansionValue(fallbackValue)
    if (!normalized || normalized === 'SINEXPANSION' || normalized === 'SINEXPANSIONN') {
      return fallbackValue
    }

    const cardNameQuery = String(cardName || '').trim()
    const result = await pool.query(
      `
        SELECT DISTINCT COALESCE(set_code, expansion, set_name) AS canonical_expansion
        FROM magic_cards
        WHERE LOWER(COALESCE(set_code, '')) = LOWER($1)
           OR LOWER(COALESCE(expansion, '')) = LOWER($1)
           OR LOWER(COALESCE(set_name, '')) = LOWER($1)
           OR LOWER(REPLACE(COALESCE(set_name, ''), ' ', '')) = LOWER($2)
           OR (
             $3 <> ''
             AND (
               LOWER(name) = LOWER($3)
               OR LOWER(card_name) = LOWER($3)
             )
           )
        ORDER BY canonical_expansion ASC
        LIMIT 1
      `,
      [fallbackValue, normalized, cardNameQuery],
    )

    const canonicalExpansion = String(result.rows?.[0]?.canonical_expansion || '').trim()
    return canonicalExpansion || fallbackValue
  } catch (error) {
    return fallbackValue
  }
}

const repairMagicInventoryExpansions = async () => {
  if (!pool) {
    return
  }

  try {
    await pool.query(`
      UPDATE inventory_cards AS i
      SET expansion = m.expansion
      FROM magic_cards AS m
      WHERE i.tcg = 'Magic'
        AND (
          LOWER(TRIM(i.card_name)) = LOWER(TRIM(m.name))
          OR LOWER(TRIM(i.card_name)) = LOWER(TRIM(m.card_name))
        )
        AND (
          i.expansion IS NULL
          OR TRIM(i.expansion) = ''
          OR LOWER(TRIM(i.expansion)) = 'sin expansion'
          OR i.expansion <> m.expansion
        )
    `)
  } catch (error) {
    console.warn('[MAGIC-INVENTORY] No se pudo reparar expansion en inventario.', error.message)
  }
}

const resolveMagicCardImageFromInventory = async ({ cardName = '', series = '' } = {}) => {
  if (!pool) {
    return ''
  }

  const cleanedCardName = String(cardName || '').trim()
  const cleanedSeries = String(series || '').trim()

  if (!cleanedCardName) {
    return ''
  }

  try {
    const nameMatch = await pool.query(
      `
        SELECT
          image_url,
          image_small_url,
          image_normal_url,
          image_large_url,
          name,
          set_name
        FROM magic_cards
        WHERE LOWER(TRIM(name)) = LOWER(TRIM($1))
        ORDER BY updated_at DESC NULLS LAST
        LIMIT 10
      `,
      [cleanedCardName],
    )

    if (!nameMatch.rows.length) {
      return ''
    }

    const candidate = cleanedSeries
      ? nameMatch.rows.find((row) => {
          const rowSetName = String(row.set_name || '').trim()
          return String(rowSetName).trim().toLowerCase() === String(cleanedSeries).trim().toLowerCase()
        }) || nameMatch.rows.find((row) => {
          const rowSetName = String(row.set_name || '').trim()
          return String(rowSetName).trim().toLowerCase().replace(/\s+/g, ' ') === String(cleanedSeries).trim().toLowerCase().replace(/\s+/g, ' ')
        }) || nameMatch.rows[0]
      : nameMatch.rows[0]

    const row = candidate || {}
    return (
      row.image_url ||
      row.image_normal_url ||
      row.image_large_url ||
      row.image_small_url ||
      ''
    )
  } catch (error) {
    return ''
  }
}

const createSessionToken = (username) => `${String(username || 'anon')}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`

const ensureTableExists = async (query) => {
  if (!pool) {
    return
  }
  await pool.query(query)
}

async function ensureAuthSeed() {
  if (!pool) {
    return
  }

  await ensureTableExists(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      username VARCHAR(100) NOT NULL UNIQUE,
      password VARCHAR(255) NOT NULL,
      full_name VARCHAR(150) NOT NULL DEFAULT 'Administrador',
      role VARCHAR(50) NOT NULL DEFAULT 'cliente',
      is_active BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `)

  await pool.query(`
    INSERT INTO users (username, password, full_name, role)
    VALUES
      ('admin', 'admin1234', 'Administrador', 'admin'),
      ('cliente', 'cliente1234', 'Cliente Portal', 'cliente')
    ON CONFLICT (username) DO NOTHING;
  `)
}

async function ensureCoreTables() {
  if (!pool) {
    return
  }

  await ensureTableExists(`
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
  `)

  await ensureTableExists(`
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
  `)

  await pool.query(`ALTER TABLE inventory_cards ADD COLUMN IF NOT EXISTS is_foil BOOLEAN NOT NULL DEFAULT false;`)

  await ensureTableExists(`
    CREATE TABLE IF NOT EXISTS tcg_cards (
      id BIGSERIAL PRIMARY KEY,
      tcg VARCHAR(20) NOT NULL,
      external_id VARCHAR(100) NOT NULL,
      name VARCHAR(255) NOT NULL,
      set_id VARCHAR(50),
      set_name VARCHAR(255),
      rarity VARCHAR(50),
      category VARCHAR(50),
      card_type VARCHAR(100),
      card_text TEXT,
      card_cost VARCHAR(50),
      card_power VARCHAR(50),
      sub_types TEXT,
      attribute VARCHAR(100),
      date_scraped DATE,
      card_image_id VARCHAR(100),
      card_image_url TEXT,
      market_price DECIMAL(12,2),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(tcg, external_id)
    );
  `)

  await ensureTableExists(`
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
  `)

  await pool.query(`ALTER TABLE magic_cards ADD COLUMN IF NOT EXISTS card_name VARCHAR(255);`)
  await pool.query(`ALTER TABLE magic_cards ADD COLUMN IF NOT EXISTS expansion VARCHAR(20);`)
  await pool.query(`ALTER TABLE magic_cards ADD COLUMN IF NOT EXISTS series VARCHAR(50);`)

  await repairMagicInventoryExpansions()

  await ensureTableExists(`
    CREATE TABLE IF NOT EXISTS op_cards (
      id BIGSERIAL PRIMARY KEY,
      tcg_card_id BIGINT NOT NULL UNIQUE REFERENCES tcg_cards(id) ON DELETE CASCADE,
      tcg VARCHAR(20) NOT NULL,
      external_id VARCHAR(100) NOT NULL,
      name VARCHAR(255) NOT NULL,
      set_id VARCHAR(50),
      set_name VARCHAR(255),
      rarity VARCHAR(50),
      category VARCHAR(50),
      card_type VARCHAR(100),
      card_text TEXT,
      card_cost VARCHAR(50),
      card_power VARCHAR(50),
      sub_types TEXT,
      attribute VARCHAR(100),
      date_scraped DATE,
      card_image_id VARCHAR(100),
      card_image_url TEXT,
      market_price DECIMAL(12,2),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(tcg, external_id)
    );
  `)

  await ensureTableExists(`
    CREATE TABLE IF NOT EXISTS one_piece_inventory_cards (
      id BIGSERIAL PRIMARY KEY,
      tcg_card_id BIGINT NOT NULL REFERENCES tcg_cards(id) ON DELETE CASCADE,
      name VARCHAR(255),
      set_id VARCHAR(80),
      set_name VARCHAR(255),
      external_id VARCHAR(120),
      card_code VARCHAR(40),
      rarity VARCHAR(50),
      quantity INTEGER NOT NULL DEFAULT 0,
      condition VARCHAR(20) DEFAULT 'NM',
      language VARCHAR(20) DEFAULT 'EN',
      cost DECIMAL(12,2),
      sale_price DECIMAL(12,2),
      status VARCHAR(20) DEFAULT 'ACTIVE',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(tcg_card_id)
    );
  `)

  await pool.query(`ALTER TABLE one_piece_inventory_cards ADD COLUMN IF NOT EXISTS name VARCHAR(255);`)
  await pool.query(`ALTER TABLE one_piece_inventory_cards ADD COLUMN IF NOT EXISTS set_id VARCHAR(80);`)
  await pool.query(`ALTER TABLE one_piece_inventory_cards ADD COLUMN IF NOT EXISTS set_name VARCHAR(255);`)
  await pool.query(`ALTER TABLE one_piece_inventory_cards ADD COLUMN IF NOT EXISTS external_id VARCHAR(120);`)
  await pool.query(`ALTER TABLE one_piece_inventory_cards ADD COLUMN IF NOT EXISTS card_code VARCHAR(40);`)
  await pool.query(`ALTER TABLE one_piece_inventory_cards ADD COLUMN IF NOT EXISTS rarity VARCHAR(50);`)

  await ensureTableExists(`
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
  `)

  await ensureTableExists(`
    CREATE TABLE IF NOT EXISTS sales (
      id SERIAL PRIMARY KEY,
      customer_name VARCHAR(150) NOT NULL DEFAULT 'Cliente',
      sale_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      total_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
      currency VARCHAR(10) NOT NULL DEFAULT 'USD',
      payment_method VARCHAR(50) NOT NULL DEFAULT 'efectivo',
      payment_code VARCHAR(20),
      status VARCHAR(50) NOT NULL DEFAULT 'completed',
      notes TEXT
    );
  `)

  await ensureTableExists(`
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
  `)

  await ensureTableExists(`
    CREATE TABLE IF NOT EXISTS customers (
      id SERIAL PRIMARY KEY,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      username VARCHAR(100) UNIQUE,
      password VARCHAR(255) NOT NULL DEFAULT 'cliente1234',
      full_name VARCHAR(150) NOT NULL DEFAULT 'Cliente',
      email VARCHAR(150),
      phone VARCHAR(50),
      role VARCHAR(50) NOT NULL DEFAULT 'cliente',
      is_active BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `)

  await pool.query(`ALTER TABLE customers ADD COLUMN IF NOT EXISTS username VARCHAR(100);`)
  await pool.query(`ALTER TABLE customers ADD COLUMN IF NOT EXISTS password VARCHAR(255);`)
  await pool.query(`ALTER TABLE customers ADD COLUMN IF NOT EXISTS role VARCHAR(50) DEFAULT 'cliente';`)
  await pool.query(`ALTER TABLE customers ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;`)

  await ensureTableExists(`
    CREATE TABLE IF NOT EXISTS apartados (
      id SERIAL PRIMARY KEY,
      customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
      customer_name VARCHAR(150) NOT NULL DEFAULT 'Cliente',
      requested_by VARCHAR(150),
      total_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
      currency VARCHAR(10) NOT NULL DEFAULT 'USD',
      payment_method VARCHAR(50) NOT NULL DEFAULT 'efectivo',
      payment_code VARCHAR(20),
      status VARCHAR(50) NOT NULL DEFAULT 'pending_payment',
      notes TEXT,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      paid_at TIMESTAMP NULL
    );
  `)

  await ensureTableExists(`
    CREATE TABLE IF NOT EXISTS apartado_items (
      id SERIAL PRIMARY KEY,
      apartado_id INTEGER NOT NULL REFERENCES apartados(id) ON DELETE CASCADE,
      item_name VARCHAR(200) NOT NULL,
      item_type VARCHAR(30) NOT NULL DEFAULT 'card',
      product_type VARCHAR(30) NOT NULL DEFAULT 'card',
      product_id VARCHAR(100),
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      unit_price NUMERIC(10,2) NOT NULL,
      subtotal NUMERIC(10,2) NOT NULL,
      currency VARCHAR(10) NOT NULL DEFAULT 'USD',
      tcg VARCHAR(50) NOT NULL DEFAULT 'Magic',
      inventory_table VARCHAR(50),
      inventory_id INTEGER
    );
  `)

  await pool.query(`
    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'apartado_items'::regclass
          AND conname = 'apartado_items_inventory_id_fkey'
      ) THEN
        ALTER TABLE apartado_items DROP CONSTRAINT apartado_items_inventory_id_fkey;
      END IF;
    END $$;
  `)

  await pool.query(`ALTER TABLE apartados ADD COLUMN IF NOT EXISTS customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL;`)
  await pool.query(`ALTER TABLE apartados ADD COLUMN IF NOT EXISTS customer_name VARCHAR(150) DEFAULT 'Cliente';`)
  await pool.query(`ALTER TABLE apartados ADD COLUMN IF NOT EXISTS requested_by VARCHAR(150);`)
  await pool.query(`ALTER TABLE apartados ADD COLUMN IF NOT EXISTS total_amount NUMERIC(10,2) NOT NULL DEFAULT 0;`)
  await pool.query(`ALTER TABLE apartados ADD COLUMN IF NOT EXISTS currency VARCHAR(10) DEFAULT 'USD';`)
  await pool.query(`ALTER TABLE apartados ADD COLUMN IF NOT EXISTS payment_method VARCHAR(50) DEFAULT 'efectivo';`)
  await pool.query(`ALTER TABLE apartados ADD COLUMN IF NOT EXISTS payment_code VARCHAR(20);`)
  await pool.query(`ALTER TABLE apartados ADD COLUMN IF NOT EXISTS status VARCHAR(50) DEFAULT 'pending_payment';`)
  await pool.query(`ALTER TABLE apartados ADD COLUMN IF NOT EXISTS notes TEXT;`)
  await pool.query(`ALTER TABLE apartados ADD COLUMN IF NOT EXISTS created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;`)
  await pool.query(`ALTER TABLE apartados ADD COLUMN IF NOT EXISTS paid_at TIMESTAMP NULL;`)

  await pool.query(`
    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'apartados'::regclass
          AND conname = 'apartados_status_check'
      ) THEN
        ALTER TABLE apartados DROP CONSTRAINT apartados_status_check;
      END IF;
    END $$;
  `)

  await pool.query(`
    ALTER TABLE apartados
    ADD CONSTRAINT apartados_status_check
    CHECK (status IN ('active', 'pending_payment', 'paid', 'cancelled'))
  `)

  await pool.query(`ALTER TABLE apartado_items ADD COLUMN IF NOT EXISTS item_name VARCHAR(200);`)
  await pool.query(`ALTER TABLE apartado_items ADD COLUMN IF NOT EXISTS product_type VARCHAR(30) DEFAULT 'card';`)
  await pool.query(`ALTER TABLE apartado_items ADD COLUMN IF NOT EXISTS product_id VARCHAR(100);`)
  await pool.query(`ALTER TABLE apartado_items ADD COLUMN IF NOT EXISTS inventory_table VARCHAR(50);`)
  await pool.query(`ALTER TABLE apartado_items ADD COLUMN IF NOT EXISTS inventory_id INTEGER;`)
  await pool.query(`ALTER TABLE apartado_items ADD COLUMN IF NOT EXISTS tcg VARCHAR(50) DEFAULT 'Magic';`)
  await pool.query(`ALTER TABLE apartado_items ADD COLUMN IF NOT EXISTS currency VARCHAR(10) DEFAULT 'USD';`)

  await pool.query(`
    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'apartado_items'
          AND column_name = 'product_id'
      ) THEN
        ALTER TABLE apartado_items
          ALTER COLUMN product_id TYPE VARCHAR(100)
          USING COALESCE(product_id::text, NULL);
      END IF;
    END $$;
  `)

  await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS role VARCHAR(50) DEFAULT 'cliente';`)
  await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;`)
  await pool.query(`ALTER TABLE sales ADD COLUMN IF NOT EXISTS customer_name VARCHAR(150) DEFAULT 'Cliente';`)
  await pool.query(`ALTER TABLE sales ADD COLUMN IF NOT EXISTS currency VARCHAR(10) DEFAULT 'USD';`)
  await pool.query(`ALTER TABLE sales ADD COLUMN IF NOT EXISTS payment_method VARCHAR(50) DEFAULT 'efectivo';`)
  await pool.query(`ALTER TABLE sales ADD COLUMN IF NOT EXISTS payment_code VARCHAR(20);`)
  await pool.query(`ALTER TABLE sales ADD COLUMN IF NOT EXISTS status VARCHAR(50) DEFAULT 'completed';`)
  await pool.query(`ALTER TABLE sales ADD COLUMN IF NOT EXISTS notes TEXT;`)
  await pool.query(`ALTER TABLE tcg_cards ADD COLUMN IF NOT EXISTS set_name VARCHAR(255);`)
  await pool.query(`ALTER TABLE tcg_cards ADD COLUMN IF NOT EXISTS card_type VARCHAR(100);`)
  await pool.query(`ALTER TABLE tcg_cards ADD COLUMN IF NOT EXISTS card_text TEXT;`)
  await pool.query(`ALTER TABLE tcg_cards ADD COLUMN IF NOT EXISTS card_cost VARCHAR(50);`)
  await pool.query(`ALTER TABLE tcg_cards ADD COLUMN IF NOT EXISTS card_power VARCHAR(50);`)
  await pool.query(`ALTER TABLE tcg_cards ADD COLUMN IF NOT EXISTS sub_types TEXT;`)
  await pool.query(`ALTER TABLE tcg_cards ADD COLUMN IF NOT EXISTS attribute VARCHAR(100);`)
  await pool.query(`ALTER TABLE tcg_cards ADD COLUMN IF NOT EXISTS date_scraped DATE;`)
  await pool.query(`ALTER TABLE op_cards ADD COLUMN IF NOT EXISTS set_name VARCHAR(255);`)
  await pool.query(`ALTER TABLE op_cards ADD COLUMN IF NOT EXISTS card_type VARCHAR(100);`)
  await pool.query(`ALTER TABLE op_cards ADD COLUMN IF NOT EXISTS card_text TEXT;`)
  await pool.query(`ALTER TABLE op_cards ADD COLUMN IF NOT EXISTS card_cost VARCHAR(50);`)
  await pool.query(`ALTER TABLE op_cards ADD COLUMN IF NOT EXISTS card_power VARCHAR(50);`)
  await pool.query(`ALTER TABLE op_cards ADD COLUMN IF NOT EXISTS sub_types TEXT;`)
  await pool.query(`ALTER TABLE op_cards ADD COLUMN IF NOT EXISTS attribute VARCHAR(100);`)
  await pool.query(`ALTER TABLE op_cards ADD COLUMN IF NOT EXISTS date_scraped DATE;`)
}

async function getInventoryFromSource() {
  if (pool) {
    try {
      const result = await pool.query('SELECT * FROM inventory ORDER BY id ASC')
      if (result.rows.length > 0) {
        return result.rows
      }
    } catch (error) {
      console.warn('Database inventory query failed. Using demo data instead.', error.message)
    }
  }

  return inMemoryInventory
}

async function getSalesFromSource() {
  if (pool) {
    try {
      const result = await pool.query('SELECT * FROM sales ORDER BY sale_date DESC LIMIT 10')
      if (result.rows.length > 0) {
        return result.rows
      }
    } catch (error) {
      console.warn('Database sales query failed. Using demo data instead.', error.message)
    }
  }

  return inMemorySales
}

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    mode: pool ? 'database' : 'demo',
    message: 'The Base TCG API is running',
  })
})

app.post('/api/magic/scanner', async (req, res) => {
  const rawText = String(req.body?.text || req.body?.scanText || '').trim()

  if (!rawText) {
    return res.status(400).json({
      ok: false,
      message: 'Debes enviar el texto escaneado para buscar la carta.',
      cards: [],
    })
  }

  try {
    const cards = await magicCardScanResolver.resolve(rawText)

    return res.json({
      ok: true,
      rawText,
      cards,
      count: cards.length,
      message: cards.length ? 'Coincidencias encontradas.' : 'No se encontraron coincidencias para esta carta.',
    })
  } catch (error) {
    return res.status(502).json({
      ok: false,
      rawText,
      cards: [],
      message: 'No se pudo resolver la carta escaneada.',
      error: error.message,
    })
  }
})

app.get('/api/auth/session-status', (req, res) => {
  const username = String(req.query?.username ?? '').trim()
  const token = String(req.query?.token ?? '').trim()

  if (!username || !token) {
    return res.status(401).json({
      ok: false,
      valid: false,
      forceLogout: true,
      message: 'No hay una sesión activa para esta cuenta.',
    })
  }

  const current = activeUserSessions.get(username)
  const isValid = !!current && current.token === token

  if (!isValid) {
    return res.status(401).json({
      ok: false,
      valid: false,
      forceLogout: true,
      message: 'La sesión fue invalidada porque se inició desde otro dispositivo.',
    })
  }

  return res.json({
    ok: true,
    valid: true,
    forceLogout: false,
    username,
  })
})

app.post('/api/auth/logout', (req, res) => {
  const username = String(req.body?.username ?? '').trim()
  const token = String(req.body?.token ?? '').trim()

  if (username) {
    const current = activeUserSessions.get(username)
    if (current && (!token || current.token === token)) {
      activeUserSessions.delete(username)
    }

    console.log(`[AUTH] Logout solicitado por ${username} en ${new Date().toISOString()}`)
  }

  return res.json({
    ok: true,
    message: 'Sesión cerrada correctamente.',
    loggedOut: true,
  })
})

app.post('/api/auth', async (req, res) => {
  const username = String(req.body?.username ?? '').trim()
  const password = String(req.body?.password ?? '').trim()

  if (!username || !password) {
    return res.status(400).json({
      ok: false,
      message: 'Debes ingresar usuario y contraseña.',
    })
  }

  if (pool) {
    try {
      const userResult = await pool.query(
        `
          SELECT id, username, full_name, role
          FROM users
          WHERE username = $1
            AND password = $2
            AND is_active = true
          LIMIT 1;
        `,
        [username, password],
      )

      if (userResult.rows.length > 0) {
        const user = userResult.rows[0]
        const role = normalizeRole(user.role)
        const sessionToken = createSessionToken(user.username)
        activeUserSessions.set(user.username, { token: sessionToken, userId: user.id, role, createdAt: Date.now() })

        return res.json({
          ok: true,
          message: 'Autenticación exitosa.',
          sessionToken,
          user: {
            id: user.id,
            username: user.username,
            full_name: user.full_name,
            role,
          },
        })
      }

      const customerResult = await pool.query(
        `
          SELECT id, username, full_name, role, is_active
          FROM customers
          WHERE username = $1
            AND password = $2
            AND is_active = true
          LIMIT 1;
        `,
        [username, password],
      )

      if (customerResult.rows.length === 0) {
        return res.status(401).json({
          ok: false,
          message: 'Credenciales inválidas.',
        })
      }

      const customer = customerResult.rows[0]
      const role = normalizeRole(customer.role)
      const sessionToken = createSessionToken(customer.username)
      activeUserSessions.set(customer.username, { token: sessionToken, userId: customer.id, role, createdAt: Date.now() })

      return res.json({
        ok: true,
        message: 'Autenticación exitosa.',
        sessionToken,
        user: {
          id: customer.id,
          username: customer.username,
          full_name: customer.full_name,
          role,
        },
      })
    } catch (error) {
      return res.status(500).json({
        ok: false,
        message: 'No se pudo validar la autenticación.',
        error: error.message,
      })
    }
  }

  if (username === 'admin' && password === 'admin1234') {
    const sessionToken = createSessionToken(username)
    activeUserSessions.set(username, { token: sessionToken, userId: 1, role: 'admin', createdAt: Date.now() })

    return res.json({
      ok: true,
      message: 'Autenticación exitosa.',
      sessionToken,
      user: {
        id: 1,
        username: 'admin',
        full_name: 'Administrador',
        role: 'admin',
      },
    })
  }

  if (username === 'cliente' && password === 'cliente1234') {
    const sessionToken = createSessionToken(username)
    activeUserSessions.set(username, { token: sessionToken, userId: 2, role: 'cliente', createdAt: Date.now() })

    return res.json({
      ok: true,
      message: 'Autenticación exitosa.',
      sessionToken,
      user: {
        id: 2,
        username: 'cliente',
        full_name: 'Cliente Portal',
        role: 'cliente',
      },
    })
  }

  return res.status(401).json({
    ok: false,
    message: 'Credenciales inválidas.',
  })
})

app.get('/api/tcg', (req, res) => {
  res.json({ tcgOptions: fallbackData.tcgOptions })
})

app.get('/api/currency/rate', async (req, res) => {
  try {
    const rate = await banxicoService.getRate()
    return res.json({
      source: 'banxico',
      rate,
      currency: 'MXN',
      updatedAt: new Date().toISOString(),
    })
  } catch (error) {
    return res.status(502).json({
      source: 'fallback',
      rate: 18.5,
      currency: 'MXN',
      error: error.message,
    })
  }
})

app.get('/api/currency/convert', async (req, res) => {
  try {
    const amount = Number(req.query.amount ?? 0)
    const from = String(req.query.from || 'USD').toUpperCase()
    const to = String(req.query.to || 'MXN').toUpperCase()
    const rate = await banxicoService.getRate()
    const converted = await banxicoService.convert(amount, from, to)

    return res.json({
      amount,
      from,
      to,
      rate,
      converted,
      updatedAt: new Date().toISOString(),
    })
  } catch (error) {
    return res.status(502).json({
      message: 'No se pudo convertir la moneda.',
      error: error.message,
    })
  }
})

app.get('/api/products', async (req, res) => {
  const inventory = await getInventoryFromSource()
  res.json(inventory)
})

app.get('/api/cards/magic', async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1))
    const limit = Math.min(200, Math.max(1, Number(req.query.limit || 20)))

    const result = await magicService.fetchMagicCards({ page, limit })
    return res.json(result)
  } catch (error) {
    return res.status(502).json({
      cards: [],
      total_cards: 0,
      source: 'error',
      message: 'No se pudo consultar el catálogo de Magic.',
      error: error.message,
    })
  }
})

app.get('/api/cards/op', async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1))
    const limit = Math.min(200, Math.max(1, Number(req.query.limit || 20)))
    const query = String(req.query.q || '').trim()

    const result = await onePieceService.fetchOnePieceCards({ page, limit, query })
    return res.json(result)
  } catch (error) {
    return res.status(502).json({
      cards: [],
      total_cards: 0,
      source: 'error',
      message: 'No se pudo consultar el catálogo de One Piece.',
      error: error.message,
    })
  }
})

app.get('/api/cards/one-piece', async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1))
    const limit = Math.min(200, Math.max(1, Number(req.query.limit || 20)))

    const result = await onePieceService.fetchOnePieceCards({ page, limit })
    return res.json(result)
  } catch (error) {
    return res.status(502).json({
      cards: [],
      total_cards: 0,
      source: 'error',
      message: 'No se pudo consultar One Piece.',
      error: error.message,
    })
  }
})

app.get('/api/client/magic', async (req, res) => {
  try {
    if (!pool) {
      console.log('[CLIENT:Magic] GET /api/client/magic -> base de datos no activa')
      return res.json({ cards: [] })
    }

    const query = String(req.query?.q || req.query?.query || '').trim()
    const cards = await clientMagicService.fetchMagicCardsFromDb(pool, query)
    logClientInventoryRequest('Magic', cards)
    return res.json({ cards })
  } catch (error) {
    console.error('[CLIENT:Magic] Error en GET /api/client/magic', error)
    return res.status(502).json({
      cards: [],
      source: 'error',
      message: 'No se pudo consultar el catálogo de Magic para clientes.',
      error: error.message,
    })
  }
})

app.get('/api/client/magic/sync', async (req, res) => {
  try {
    if (!pool) {
      return res.json({ ok: true, synced: 0, source: 'no-db' })
    }

    const page = Math.max(1, Number(req.query.page || 1))
    const limit = Math.min(200, Math.max(1, Number(req.query.limit || 20)))
    const query = String(req.query.q || req.query.query || 'game:paper lang:en').trim() || 'game:paper lang:en'

    const synced = await magicService.syncMagicCardsFromScryfall({ pool, page, limit, query })
    return res.json({ ok: true, ...synced })
  } catch (error) {
    return res.status(502).json({ ok: false, error: error.message })
  }
})

const onePieceClientRouter = createOnePieceClientRoutes(pool)
app.use('/api/op', onePieceClientRouter)
app.use('/api/client/one-piece', onePieceClientRouter)

app.get('/api/client/one-piece', async (req, res) => {
  try {
    const query = String(req.query.q || req.query.search || '').trim()
    const cards = pool
      ? await clientOnePieceService.fetchCatalogCardsFromDb(pool, query)
      : await clientOnePieceService.fetchAllCardsFromApi()
    console.log(`[CLIENT:OnePiece] GET /api/client/one-piece -> ${cards.length} cartas`)
    return res.json({ cards })
  } catch (error) {
    console.error('[CLIENT:OnePiece] Error en GET /api/client/one-piece', error)
    return res.status(502).json({
      cards: [],
      source: 'error',
      message: 'No se pudo consultar el catálogo de One Piece para clientes.',
      error: error.message,
    })
  }
})

app.get('/api/client/onepiece', async (req, res) => {
  return res.redirect('/api/client/one-piece')
})

app.get('/api/client/cards/op', async (req, res) => {
  return res.redirect('/api/client/one-piece')
})

app.get('/api/client/cards/magic', async (req, res) => {
  return res.redirect('/api/client/magic')
})

app.get('/api/cards/search', async (req, res) => {
  try {
    const query = String(req.query.q || 'game:paper lang:en').trim()
    const page = Math.max(1, Number(req.query.page || 1))
    const limit = Math.min(200, Math.max(1, Number(req.query.limit || 20)))

    if (!query) {
      return res.status(400).json({ message: 'Query parameter q is required.' })
    }

    const result = await magicService.fetchScryfallCardsSearch({ query, page, limit })
    return res.json({ ...result, source: 'scryfall' })
  } catch (error) {
    return res.status(502).json({
      message: 'No se pudo consultar Scryfall.',
      error: error.message,
    })
  }
})

app.get('/api/cards/named', async (req, res) => {
  try {
    const name = String(req.query.name || req.query.fuzzy || '').trim()

    if (!name) {
      return res.status(400).json({ message: 'Query parameter name is required.' })
    }

    const card = await magicService.fetchScryfallCardByName(name)
    if (!card) {
      return res.status(404).json({ message: `No se encontró la carta: ${name}` })
    }

    return res.json({
      card: magicService.normalizeScryfallCard(card),
      source: 'scryfall',
    })
  } catch (error) {
    return res.status(502).json({
      message: 'No se pudo consultar la carta por nombre.',
      error: error.message,
    })
  }
})

app.get('/api/cards/:id', async (req, res) => {
  try {
    const id = String(req.params.id || '').trim()
    if (!id) {
      return res.status(400).json({ message: 'Card id is required.' })
    }

    const card = await magicService.fetchScryfallCardById(id)
    if (!card) {
      return res.status(404).json({ message: `No se encontró la carta con id: ${id}` })
    }

    return res.json({
      card: magicService.normalizeScryfallCard(card),
      source: 'scryfall',
    })
  } catch (error) {
    return res.status(502).json({
      message: 'No se pudo consultar la carta por id.',
      error: error.message,
    })
  }
})

app.get('/api/inventory', async (req, res) => {
  const selectedTcg = String(req.query.tcg || '').trim()

  if (pool && selectedTcg) {
    try {
      const normalizedTcg = selectedTcg.toLowerCase() === 'one piece' || selectedTcg.toLowerCase() === 'one-piece' ? 'One Piece' : 'Magic'

      if (normalizedTcg === 'One Piece') {
        const result = await pool.query(
          'SELECT id, quantity, name, expansion, series, rarity, card_code, created_at FROM one_piece_inventory_cards ORDER BY name ASC',
        )

        const cards = result.rows.map((row) => ({
          ...row,
          tcg: 'One Piece',
          card_name: row.name || '',
          name: row.name || '',
          code: row.card_code || '',
        }))

        console.log('[Backend] Cartas extraídas One Piece:', cards.map((card) => ({
          name: card.name,
          quantity: card.quantity,
          expansion: card.expansion,
          series: card.series,
          rarity: card.rarity,
        })))

        return res.json({ cards })
      }

      const result = await pool.query(
        'SELECT id, quantity, card_name, expansion, series, tcg, created_at FROM inventory_cards ORDER BY card_name ASC',
      )

      const cards = result.rows.map((row) => ({
        ...row,
        tcg: 'Magic',
        name: row.card_name || '',
        code: row.series || '',
      }))

      console.log('[Backend] Cartas extraídas Magic:', cards.map((card) => ({
        name: card.name,
        quantity: card.quantity,
        expansion: card.expansion,
        series: card.series,
        tcg: card.tcg,
      })))

      return res.json({ cards })
    } catch (error) {
      return res.status(500).json({ message: 'No se pudo consultar el inventario por TCG.', error: error.message })
    }
  }

  const inventory = await getInventoryFromSource()
  res.json(inventory)
})

app.get('/api/dashboard', async (req, res) => {
  const inventory = await getInventoryFromSource()
  const sales = await getSalesFromSource()

  const totalStock = inventory.reduce((sum, item) => sum + Number(item.stock || 0), 0)
  const totalRevenue = sales.reduce((sum, item) => sum + Number(item.total || 0), 0)

  res.json({
    inventoryCount: inventory.length,
    totalStock,
    salesCount: sales.length,
    totalRevenue,
    sales,
  })
})

app.get('/api/admin/calendar', async (req, res) => {
  if (!pool) {
    return res.json([])
  }

  try {
    const result = await pool.query('SELECT * FROM calendar_events WHERE is_active = true ORDER BY id ASC')
    return res.json(result.rows)
  } catch (error) {
    return res.status(500).json({ message: 'No se pudo consultar el calendario.', error: error.message })
  }
})

app.post('/api/admin/calendar', async (req, res) => {
  if (!pool) {
    return res.status(400).json({ message: 'La base de datos no está activa.' })
  }

  const { day_of_week, title, subtitle, event_time, tcg_name } = req.body || {}
  if (!day_of_week || !title) {
    return res.status(400).json({ message: 'day_of_week y title son obligatorios.' })
  }

  try {
    const result = await pool.query(
      'INSERT INTO calendar_events (day_of_week, title, subtitle, event_time, tcg_name) VALUES ($1, $2, $3, $4, $5) RETURNING *',
      [String(day_of_week).toUpperCase(), String(title).trim(), String(subtitle || '').trim(), String(event_time || '').trim(), String(tcg_name || '').trim()],
    )
    return res.status(201).json(result.rows[0])
  } catch (error) {
    return res.status(500).json({ message: 'No se pudo guardar el evento.', error: error.message })
  }
})

app.put('/api/admin/calendar/:id', async (req, res) => {
  if (!pool) {
    return res.status(400).json({ message: 'La base de datos no está activa.' })
  }

  try {
    const result = await pool.query(
      'UPDATE calendar_events SET day_of_week = $1, title = $2, subtitle = $3, event_time = $4, tcg_name = $5 WHERE id = $6 RETURNING *',
      [String(req.body.day_of_week || '').toUpperCase(), String(req.body.title || '').trim(), String(req.body.subtitle || '').trim(), String(req.body.event_time || '').trim(), String(req.body.tcg_name || '').trim(), Number(req.params.id)],
    )
    return res.json(result.rows[0])
  } catch (error) {
    return res.status(500).json({ message: 'No se pudo actualizar el evento.', error: error.message })
  }
})

app.delete('/api/admin/calendar/:id', async (req, res) => {
  if (!pool) {
    return res.status(400).json({ message: 'La base de datos no está activa.' })
  }

  try {
    await pool.query('DELETE FROM calendar_events WHERE id = $1', [Number(req.params.id)])
    return res.json({ ok: true })
  } catch (error) {
    return res.status(500).json({ message: 'No se pudo eliminar el evento.', error: error.message })
  }
})

app.get('/api/admin/inventory', async (req, res) => {
  if (!pool) {
    return res.json({ cards: [], sealedProducts: [] })
  }

  try {
    const [magicCards, opResult, sealedResult] = await Promise.all([
      clientMagicService.fetchMagicCardsFromDb(pool, ''),
      pool.query('SELECT *, $1::text AS tcg, name AS card_name, card_code AS code FROM one_piece_inventory_cards ORDER BY created_at DESC LIMIT 200', ['One Piece']),
      pool.query('SELECT * FROM sealed_products ORDER BY created_at DESC LIMIT 200'),
    ])

    const cards = [
      ...magicCards.map((card) => ({
        ...card,
        id: card.inventory_id ?? card.id,
        tcg: card.tcg || 'Magic',
        card_name: card.card_name || card.name || '',
        name: card.name || card.card_name || '',
        set_name: card.set_name || card.set || card.expansion || card.series || 'Magic',
        expansion: card.expansion || card.set_name || card.set || card.series || 'Magic',
        series: card.series || '',
        quantity: Number(card.quantity ?? card.inventoryQuantity ?? 0),
      })),
      ...opResult.rows.map((row) => ({
        ...row,
        tcg: 'One Piece',
        card_name: row.name || row.card_name || '',
        name: row.name || row.card_name || '',
        rarity: row.rarity || '',
        code: row.card_code || '',
        set_name: row.expansion || row.set_name || 'One Piece',
        image_url: row.image_url || row.image || '',
      })),
    ]

    return res.json({
      cards,
      sealedProducts: sealedResult.rows,
    })
  } catch (error) {
    return res.status(500).json({ message: 'No se pudo consultar el inventario.', error: error.message })
  }
})

app.delete('/api/admin/inventory/cards/:id', async (req, res) => {
  if (!pool) {
    return res.status(400).json({ message: 'La base de datos no está activa.' })
  }

  const cardId = Number(req.params.id)
  const tcg = String(req.query.tcg || '').trim()
  if (!Number.isInteger(cardId) || cardId <= 0) {
    return res.status(400).json({ message: 'El ID de la carta no es válido.' })
  }

  try {
    const targetTable = tcg.toLowerCase() === 'one piece' ? 'one_piece_inventory_cards' : 'inventory_cards'
    const result = await pool.query(`DELETE FROM ${targetTable} WHERE id = $1 RETURNING *`, [cardId])

    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'La carta no existe en el inventario.' })
    }

    return res.json({ ok: true, deleted: result.rows[0], tcg: targetTable === 'one_piece_inventory_cards' ? 'One Piece' : 'Magic' })
  } catch (error) {
    return res.status(500).json({ message: 'No se pudo eliminar la carta del inventario.', error: error.message })
  }
})

app.post('/api/admin/inventory/cards/bulk', async (req, res) => {
  if (!pool) {
    return res.status(400).json({ message: 'La base de datos no está activa.' })
  }

  const text = String(req.body?.text || '').trim()
  if (!text) {
    return res.status(400).json({ message: 'Debes enviar el texto de cartas.' })
  }

  const lines = text.split(/\n+/).map((line) => line.trim()).filter(Boolean)
  const values = []
  const selectedTcg = String(req.body?.tcg || '').trim()

  const normalizeOnePieceRarity = (rawRarity) => {
    const value = String(rawRarity || '').trim().toLowerCase()
    if (!value) return null
    if (value.includes('alternate') || value.includes('alt')) return 'aa'
    if (value.includes('promo')) return 'promo'
    if (value.includes('common') || value === 'c') return 'c'
    if (value.includes('leader') || value === 'l') return 'l'
    if (value.includes('rare') || value === 'r') return 'r'
    if (value.includes('super') || value === 'sr') return 'sr'
    return value
  }

  for (const rawLine of lines) {
    const line = rawLine.replace(/^\s*(Magic|One\s*piece)\s*:\s*/i, '').trim()
    const foilMarker = /\*F\*/i.test(line)
    const cleanLine = line.replace(/\*F\*/gi, '').replace(/\s+/g, ' ').trim()
    const sourceTcg = /^(Magic)\s*:/i.test(rawLine)
      ? 'Magic'
      : /^(One\s*piece)\s*:/i.test(rawLine)
        ? 'One Piece'
        : (selectedTcg || 'Magic')

    const magicMatch = cleanLine.match(/^(\d+)\s+(.+?)\s+\(([^)]+)\)\s+(.+)$/)
    if (magicMatch) {
      const [, quantity, cardName, expansion, series] = magicMatch
      const cleanedSeries = String(series).replace(/\*F\*/gi, '').trim()
      const isFoil = foilMarker || /\*F\*/i.test(String(series || ''))
      values.push({ quantity: Number(quantity) || 1, cardName: cardName.trim(), expansion: expansion.trim(), series: cleanedSeries, tcg: sourceTcg || 'Magic', is_foil: isFoil })
      continue
    }

    const onePieceCodeAndRarityMatch = line.match(/^(\d+)\s+(.+?)\s+([A-Z]{2,5}\d{2,4})\s*[- ]?\s*(\d{2,4})\s*([A-Za-z]+)?$/i)
    if (onePieceCodeAndRarityMatch) {
      const [, quantity, cardName, expansion, series, rarity] = onePieceCodeAndRarityMatch
      const normalizedRarity = normalizeOnePieceRarity(rarity)
      values.push({
        quantity: Number(quantity) || 1,
        cardName: cardName.trim(),
        expansion: expansion.trim(),
        series: series.trim(),
        rarity: normalizedRarity,
        tcg: sourceTcg === 'Magic' ? 'Magic' : 'One Piece',
        cardCode: `${expansion.trim()}-${series.trim()}`,
      })
      continue
    }

    const onePieceNewFormatMatch = line.match(/^(\d+)\s+(.+?)\s+\(([A-Z0-9]+)\s*[- ]\s*(\d+[A-Z0-9]*)\)\s+\(([^)]+)\)$/i)
    if (onePieceNewFormatMatch) {
      const [, quantity, cardName, expansion, series, rarityLabel] = onePieceNewFormatMatch
      const normalizedRarity = normalizeOnePieceRarity(rarityLabel)
      values.push({
        quantity: Number(quantity) || 1,
        cardName: cardName.trim(),
        expansion: expansion.trim(),
        series: series.trim(),
        rarity: normalizedRarity,
        tcg: sourceTcg === 'Magic' ? 'Magic' : 'One Piece',
        cardCode: `${expansion.trim()}-${series.trim()}`,
      })
      continue
    }

    const onePieceMatch = line.match(/^(\d+)\s+(.+?)\s+([A-Z0-9]+)\s*[- ]\s*(\d+[A-Z0-9-]*)\s*([A-Za-z0-9]+)?$/i)
    if (onePieceMatch) {
      const [, quantity, cardName, expansion, series, rarity] = onePieceMatch
      values.push({
        quantity: Number(quantity) || 1,
        cardName: cardName.trim(),
        expansion: expansion.trim(),
        series: series.trim(),
        rarity: normalizeOnePieceRarity(rarity),
        tcg: sourceTcg === 'Magic' ? 'Magic' : 'One Piece',
        cardCode: `${expansion.trim()}-${series.trim()}`,
      })
      continue
    }

    const onePieceSpaceMatch = line.match(/^(\d+)\s+(.+?)\s+([A-Z0-9]+)\s+(\d+[A-Z0-9-]*)\s*([A-Za-z0-9]+)?$/i)
    if (onePieceSpaceMatch) {
      const [, quantity, cardName, expansion, series, rarity] = onePieceSpaceMatch
      values.push({
        quantity: Number(quantity) || 1,
        cardName: cardName.trim(),
        expansion: expansion.trim(),
        series: series.trim(),
        rarity: normalizeOnePieceRarity(rarity),
        tcg: sourceTcg === 'Magic' ? 'Magic' : 'One Piece',
        cardCode: `${expansion.trim()}-${series.trim()}`,
      })
      continue
    }

    const fallbackMatch = line.match(/^(\d+)\s+(.+)$/)
    if (fallbackMatch) {
      const [, quantity, cardName] = fallbackMatch
      values.push({ quantity: Number(quantity) || 1, cardName: cardName.trim(), expansion: 'Sin expansión', series: 'Sin expansión', tcg: sourceTcg || 'Magic' })
    }
  }

  if (values.length === 0) {
    return res.status(400).json({ message: 'No se pudo interpretar el formato. Usa: 1 Yamato (079) OP16-079 L o 1 Sonic the Hedgehog (SLD) 2087' })
  }

  try {
    const inserted = []
    for (const item of values) {
      if (item.tcg === 'One Piece') {
        const result = await pool.query(
          'INSERT INTO one_piece_inventory_cards (quantity, name, expansion, series, rarity, card_code) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *',
          [item.quantity, item.cardName, item.expansion, item.series, item.rarity, item.cardCode],
        )
        inserted.push({ ...result.rows[0], tcg: 'One Piece' })
        continue
      }

      const canonicalExpansion = await resolveInventoryMagicExpansion(item.cardName, item.expansion, item.series)
      const result = await pool.query(
        'INSERT INTO inventory_cards (quantity, card_name, expansion, series, is_foil, tcg) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *',
        [item.quantity, item.cardName, canonicalExpansion, item.series, Boolean(item.is_foil), item.tcg],
      )
      inserted.push({ ...result.rows[0], tcg: item.tcg })
    }

    await repairMagicInventoryExpansions()

    return res.status(201).json({ ok: true, inserted })
  } catch (error) {
    return res.status(500).json({ message: 'No se pudo guardar el inventario.', error: error.message })
  }
})

app.post('/api/admin/inventory/sealed-product', async (req, res) => {
  if (!pool) {
    return res.status(400).json({ message: 'La base de datos no está activa.' })
  }

  const { name, category, description, price, stock, image_url } = req.body || {}
  if (!name || !price) {
    return res.status(400).json({ message: 'name y price son obligatorios.' })
  }

  try {
    const result = await pool.query(
      'INSERT INTO sealed_products (name, category, description, price, stock, image_url) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *',
      [String(name).trim(), String(category || 'sealed_product').trim(), String(description || '').trim(), Number(price), Number(stock || 0), String(image_url || '').trim()],
    )
    return res.status(201).json(result.rows[0])
  } catch (error) {
    return res.status(500).json({ message: 'No se pudo guardar el producto sellado.', error: error.message })
  }
})

const buildFallbackCardImage = (name, setLabel = 'The Base TCG', accent = '#f59e0b') => {
  const safeName = String(name || 'Carta').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const safeSet = String(setLabel || 'The Base TCG').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="300" height="420" viewBox="0 0 300 420">
      <defs>
        <linearGradient id="g" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0%" stop-color="#0f172a"/>
          <stop offset="100%" stop-color="#111827"/>
        </linearGradient>
      </defs>
      <rect width="300" height="420" rx="18" fill="url(#g)"/>
      <rect x="12" y="12" width="276" height="396" rx="12" fill="none" stroke="${accent}" stroke-opacity="0.8"/>
      <circle cx="150" cy="130" r="72" fill="${accent}" fill-opacity="0.12"/>
      <path d="M76 150h148M76 192h148M76 234h148" stroke="${accent}" stroke-opacity="0.28" stroke-width="2"/>
      <text x="150" y="150" text-anchor="middle" font-size="28" fill="#f8fafc" font-family="Arial, Helvetica, sans-serif" font-weight="700">${safeName}</text>
      <text x="150" y="290" text-anchor="middle" font-size="18" fill="${accent}" font-family="Arial, Helvetica, sans-serif" font-weight="700">${safeSet}</text>
      <text x="150" y="322" text-anchor="middle" font-size="14" fill="#cbd5e1" font-family="Arial, Helvetica, sans-serif">The Base TCG</text>
    </svg>
  `

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

app.get('/api/admin/search-cards', async (req, res) => {
  const query = String(req.query.q || '').trim()
  if (!query || !pool) {
    return res.json({ cards: [] })
  }

  try {
    const inventoryResult = await pool.query(
      `
        SELECT *
        FROM inventory_cards
        WHERE quantity > 0
          AND (
            card_name ILIKE $1
            OR expansion ILIKE $1
            OR series ILIKE $1
          )
        ORDER BY card_name ASC
        LIMIT 20
      `,
      [`%${query}%`],
    )

    const opInventoryResult = await pool.query(
      `
        SELECT *
        FROM one_piece_inventory_cards
        WHERE quantity > 0
          AND (
            name ILIKE $1
            OR expansion ILIKE $1
            OR series ILIKE $1
            OR card_code ILIKE $1
          )
        ORDER BY name ASC
        LIMIT 20
      `,
      [`%${query}%`],
    )

    const inventoryRows = [
      ...inventoryResult.rows.map((row) => ({ ...row, tcg: 'Magic', card_name: row.card_name, name: row.card_name })),
      ...opInventoryResult.rows.map((row) => ({ ...row, tcg: 'One Piece', card_name: row.name, name: row.name })),
    ]

    const cards = []

    for (const item of inventoryRows) {
      let cardMeta = null
      let resolvedImage = ''
      let match = null
      const tcgName = String(item.tcg || 'Magic').toLowerCase()
      const expansionValue = String(item.expansion || '').trim()
      const seriesValue = String(item.series || '').trim()
      const expansionCode = `${expansionValue}${seriesValue ? `-${seriesValue}` : ''}`.trim()
      const itemCardName = String(item.card_name || item.name || '').trim().toLowerCase()
      const itemRarity = String(item.rarity || '').trim().toLowerCase()

      try {
        if (tcgName === 'one piece') {
          const code = String(expansionCode || item.card_code || '').trim().toUpperCase()
          const normalizedExpansion = String(expansionValue || '').trim().toUpperCase()
          const normalizedSeries = String(seriesValue || '').trim().toUpperCase()
          const normalizedExpansionKey = normalizedExpansion.toLowerCase().replace(/[^a-z0-9]/g, '')
          const normalizedSeriesKey = normalizedSeries.toLowerCase().replace(/[^a-z0-9]/g, '')
          const exactCodeKey = code.toLowerCase().replace(/[^a-z0-9]/g, '')

          const normalizeRarityKey = (value) => {
            const normalized = String(value || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '')
            if (!normalized) {
              return ''
            }

            const aliases = {
              l: 'l',
              leader: 'l',
              lead: 'l',
              c: 'c',
              common: 'c',
              comm: 'c',
              r: 'r',
              rare: 'r',
              ra: 'r',
              sr: 'sr',
              superrare: 'sr',
              aa: 'aa',
              altart: 'aa',
              altartwork: 'aa',
            }

            return aliases[normalized] || normalized
          }

          const extractCodeCandidates = (value) => {
            const text = String(value || '')
            if (!text.trim()) {
              return []
            }

            const normalizedTexts = new Set()
            const patterns = [
              /\b(?:OP|ST|DON|PROMO|SP|[A-Z]{2,5})\d{2,4}-\d{2,4}\b/gi,
              /\b(?:OP|ST|DON|PROMO|SP|[A-Z]{2,5})\d{2,4}\d{3}\b/gi,
              /\b\d{2,4}-\d{2,4}\b/g,
            ]

            for (const pattern of patterns) {
              for (const match of text.matchAll(pattern)) {
                const candidate = String(match[0] || '').trim()
                if (!candidate) {
                  continue
                }

                normalizedTexts.add(candidate.toUpperCase())
                normalizedTexts.add(candidate.replace(/[^A-Z0-9]/gi, '').toUpperCase())
              }
            }

            return [...normalizedTexts]
          }

          const targetCodeCandidates = new Set([
            code,
            `${expansionValue}-${seriesValue}`,
            `${expansionValue}${seriesValue}`,
            `${normalizedExpansionKey}${normalizedSeriesKey}`,
            ...extractCodeCandidates(item.card_code || item.card_name || item.name || ''),
            ...extractCodeCandidates(`${expansionValue} ${seriesValue}`),
          ].filter(Boolean))

          const itemRarityKey = normalizeRarityKey(itemRarity)
          const inventoryMatches = Array.isArray(inventoryRows)
            ? inventoryRows.filter((candidate) => {
              if (candidate.tcg !== 'One Piece') {
                return false
              }
              const candidateName = String(candidate.card_name || candidate.name || '').trim().toLowerCase()
              return candidateName && (candidateName === itemCardName || candidateName.includes(itemCardName) || itemCardName.includes(candidateName))
            })
            : []

          const searchCandidates = Array.from(new Set([
            item.card_name,
            `${item.card_name} ${normalizedExpansion}`,
            `${item.card_name} ${normalizedSeries}`,
            `${item.card_name} ${code}`,
            `${normalizedExpansion}-${normalizedSeries}`,
            `${normalizedExpansion} ${item.card_name}`,
            code,
            ...inventoryMatches.map((candidate) => `${candidate.card_name || candidate.name || item.card_name} ${candidate.expansion || ''} ${candidate.series || ''}`.trim()),
            ...inventoryMatches.map((candidate) => String(candidate.card_name || candidate.name || item.card_name).trim()),
          ].filter(Boolean)))

          const onePieceCards = await onePieceService.fetchOnePieceCards({ query: searchCandidates[0] || item.card_name, queries: searchCandidates, page: 1, limit: 80 })

          const cardMatches = (onePieceCards.cards || []).map((card) => {
            const identifiers = [
              card.card_set_id,
              card.card_image_id,
              card.set_id,
              card.id,
              card.set,
              card.set_name,
              card.card_set,
              card.series,
              card.name,
              card.card_name,
              card.rarity,
              card.card_rarity,
            ].filter(Boolean).map((value) => String(value).toLowerCase())

            const cardName = String(card.name || card.card_name || card.title || card.cardName || '').trim().toLowerCase()
            const cardRarity = String(card.rarity || card.card_rarity || card.cardRarity || '').trim().toLowerCase()
            const cardRarityKey = normalizeRarityKey(cardRarity)
            const normalizeComparableName = (value) => String(value || '')
              .replace(/\s*\([^)]*\)/g, ' ')
              .replace(/\s*[-_]+\s*/g, ' ')
              .replace(/[^a-z0-9\s]/gi, ' ')
              .replace(/\s+/g, ' ')
              .trim()
              .toLowerCase()
            const normalizedItemName = normalizeComparableName(itemCardName)
            const normalizedCardName = normalizeComparableName(cardName)
            const exactNameMatch = normalizedItemName === normalizedCardName
              || normalizedItemName.includes(normalizedCardName)
              || normalizedCardName.includes(normalizedItemName)
            const rawItemName = String(item.card_name || item.name || '').trim()
            const rawCardName = String(card.name || card.card_name || '').trim()
            const exactVariantNameMatch = rawItemName.toLowerCase() === rawCardName.toLowerCase()
              || rawItemName.toLowerCase().includes(rawCardName.toLowerCase())
              || rawCardName.toLowerCase().includes(rawItemName.toLowerCase())
            const altArtIntent = /alternate art|alt art|altart/i.test(itemCardName)
            const cardAltArtMatch = /alternate art|alt art|altart/i.test(cardName)
              || /alternate art|alt art|altart/i.test(String(card.card_name || card.name || ''))
              || /_p1|alt/i.test(String(card.card_image_id || card.card_set_id || ''))
            const inventoryVariantExactMatch = altArtIntent ? cardAltArtMatch : !cardAltArtMatch
            const codeStrings = [
              ...extractCodeCandidates(card.card_set_id || ''),
              ...extractCodeCandidates(card.card_image_id || ''),
              ...extractCodeCandidates(card.set_id || ''),
              ...extractCodeCandidates(card.set || ''),
              ...extractCodeCandidates(card.card_code || ''),
              ...extractCodeCandidates(card.name || ''),
              ...extractCodeCandidates(card.card_name || ''),
            ]
            const exactCodeMatch = codeStrings.length > 0
              ? [...targetCodeCandidates].some((targetCode) => {
                const normalizedTarget = String(targetCode).trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
                return codeStrings.some((value) => {
                  const normalizedValue = String(value).trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
                  return normalizedValue === normalizedTarget || normalizedValue.includes(normalizedTarget) || normalizedTarget.includes(normalizedValue)
                })
              })
              : false
            const expansionMatch = identifiers.some((identifier) => identifier.replace(/[^a-z0-9]/g, '') === normalizedExpansionKey)
            const seriesMatch = normalizedSeriesKey
              ? identifiers.some((identifier) => identifier.replace(/[^a-z0-9]/g, '').includes(normalizedSeriesKey) || normalizedSeriesKey.includes(identifier.replace(/[^a-z0-9]/g, '')))
              : false
            const rarityMatch = itemRarityKey && cardRarityKey ? itemRarityKey === cardRarityKey : false
            const cardPrice = Number(card.market_price ?? card.inventory_price ?? card.price ?? card.prices?.usd ?? 0)
            const hasPrice = cardPrice > 0

            const variantScore = onePieceService.scoreOnePieceVariantMatch(rawItemName, rawCardName)
            const altArtBoost = altArtIntent && cardAltArtMatch ? 400 : 0
            const altArtPenalty = altArtIntent && !cardAltArtMatch ? -600 : 0
            const exactVariantScore = inventoryVariantExactMatch ? 250 : 0

            return {
              card,
              score: (Number(exactCodeMatch) * 280) + (Number(exactNameMatch) * 220) + (Number(expansionMatch) * 120) + (Number(seriesMatch) * 120) + (Number(rarityMatch) * 90) + (Number(hasPrice) * 15) + exactVariantScore + altArtBoost + altArtPenalty + variantScore,
              exactNameMatch,
              exactCodeMatch,
              expansionMatch,
              seriesMatch,
              rarityMatch,
              cardPrice,
              cardName,
              cardRarity,
              cardRarityKey,
              cardAltArtMatch,
              altArtIntent,
              exactVariantNameMatch,
              inventoryVariantExactMatch,
            }
          })

          const rankedMatches = cardMatches
            .filter((entry) => {
              const card = entry.card
              const cardName = String(card.name || card.card_name || card.title || card.cardName || '').trim().toLowerCase()
              const cardRarity = String(card.rarity || card.card_rarity || card.cardRarity || '').trim().toLowerCase()
              const cardRarityKey = normalizeRarityKey(cardRarity)
              const normalizeComparableName = (value) => String(value || '')
                .replace(/\s*\([^)]*\)/g, ' ')
                .replace(/\s*[-_]+\s*/g, ' ')
                .replace(/[^a-z0-9\s]/gi, ' ')
                .replace(/\s+/g, ' ')
                .trim()
                .toLowerCase()
              const normalizedItemName = normalizeComparableName(itemCardName)
              const normalizedCardName = normalizeComparableName(cardName)
              const idValues = [
                card.card_set_id,
                card.card_image_id,
                card.set_id,
                card.id,
                card.set,
                card.set_name,
                card.card_set,
                card.series,
                card.name,
                card.card_name,
                card.rarity,
                card.card_rarity,
              ].filter(Boolean).map((value) => String(value).toLowerCase())
              const normalizedIdentifiers = idValues.map((value) => value.replace(/[^a-z0-9]/g, ''))
              const exactName = normalizedItemName === normalizedCardName || normalizedItemName.includes(normalizedCardName) || normalizedCardName.includes(normalizedItemName)
              const rawItemName = String(item.card_name || item.name || '').trim()
              const rawCardName = String(card.name || card.card_name || '').trim()
              const exactVariantNameMatch = rawItemName.toLowerCase() === rawCardName.toLowerCase()
                || rawItemName.toLowerCase().includes(rawCardName.toLowerCase())
                || rawCardName.toLowerCase().includes(rawItemName.toLowerCase())
              const altArtIntent = /alternate art|alt art|altart/i.test(itemCardName)
              const cardAltArtMatch = /alternate art|alt art|altart/i.test(cardName)
                || /alternate art|alt art|altart/i.test(String(card.card_name || card.name || ''))
                || /_p1|alt/i.test(String(card.card_image_id || card.card_set_id || ''))
              const inventoryVariantExactMatch = altArtIntent ? cardAltArtMatch : !cardAltArtMatch
              const exactCode = normalizedIdentifiers.some((value) => value === exactCodeKey || value === `${normalizedExpansionKey}${normalizedSeriesKey}`)
              const exactCodeFromTarget = [...targetCodeCandidates].some((targetCode) => {
                const normalizedTarget = String(targetCode).trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
                return normalizedIdentifiers.some((identifier) => {
                  const normalizedIdentifier = String(identifier || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
                  return normalizedIdentifier === normalizedTarget || normalizedIdentifier.includes(normalizedTarget) || normalizedTarget.includes(normalizedIdentifier)
                })
              })
              const setMatch = normalizedIdentifiers.some((value) => value === normalizedExpansionKey)
              const seriesExact = normalizedSeriesKey
                ? normalizedIdentifiers.some((value) => value.includes(normalizedSeriesKey) || normalizedSeriesKey.includes(value))
                : false
              const rarityMatch = itemRarityKey && cardRarityKey ? itemRarityKey === cardRarityKey : false
              const variantPriorityScore = onePieceService.scoreOnePieceVariantMatch(rawItemName, rawCardName)
              const exactSetLine = exactName && setMatch && (seriesExact || exactCodeFromTarget || exactCode) && (!itemRarityKey || rarityMatch || !cardRarityKey)
              const exactVariantLine = exactName && (exactCodeFromTarget || exactCode || setMatch) && (!itemRarityKey || rarityMatch || !cardRarityKey)
              const altArtRequirement = altArtIntent ? cardAltArtMatch : true
              const variantPriority = altArtIntent ? cardAltArtMatch : !cardAltArtMatch

              return altArtRequirement && variantPriority && (exactSetLine || exactVariantLine || (exactName && (exactCodeFromTarget || exactCode) && (!itemRarityKey || rarityMatch)) || variantPriorityScore > 0)
            })
            .sort((a, b) => b.score - a.score)

          console.log('[OP_DEBUG] one piece candidate ranking', {
            inventoryId: item.id,
            itemCardName,
            expansionValue,
            seriesValue,
            itemRarity,
            itemRarityKey,
            candidates: rankedMatches.slice(0, 6).map((entry) => ({
              name: entry.card.name || entry.card.card_name || entry.card.title || entry.card.cardName,
              set: entry.card.set || entry.card.set_name || entry.card.card_set || '',
              series: entry.card.series || '',
              rarity: entry.card.rarity || entry.card.card_rarity || entry.card.cardRarity || '',
              rarityKey: entry.cardRarityKey,
              price: Number(entry.card.market_price ?? entry.card.inventory_price ?? entry.card.price ?? entry.card.prices?.usd ?? 0),
              exactNameMatch: entry.exactNameMatch,
              expansionMatch: entry.expansionMatch,
              seriesMatch: entry.seriesMatch,
              exactCodeMatch: entry.exactCodeMatch,
              rarityMatch: entry.rarityMatch,
              score: entry.score,
            })),
          })

          const inventoryNameMatches = inventoryMatches

          const inventoryNameMatch = inventoryNameMatches.find((candidate) => {
            const candidateExp = String(candidate.expansion || '').trim().toUpperCase()
            const candidateSeries = String(candidate.series || '').trim().toUpperCase()
            const candidateRarity = String(candidate.rarity || '').trim().toLowerCase()
            const candidateCode = `${candidateExp}${candidateSeries ? `-${candidateSeries}` : ''}`.trim().toUpperCase()
            return (
              (!normalizedSeries && !candidateSeries) ||
              candidateSeries === normalizedSeries ||
              candidateCode === code ||
              (itemRarityKey && normalizeRarityKey(candidateRarity) === itemRarityKey)
            )
          }) || inventoryNameMatches[0] || null

          match = rankedMatches[0]?.card || inventoryNameMatch || null
          const imageFromApi = match?.image_url || match?.image || match?.image_small_url || match?.card_image || ''
          const inventoryFallbackImage = match && (match.image_url || match.image || match.image_small_url || match.card_image)
          resolvedImage = imageFromApi || inventoryFallbackImage || (code ? `https://optcgapi.com/media/static/Card_Images/${code}.jpg` : '')
        }

        if (!resolvedImage && tcgName !== 'one piece') {
          cardMeta = await magicService.fetchScryfallCardByName(item.card_name)
        }
      } catch (error) {
        cardMeta = null
      }

      const imageUrl =
        resolvedImage ||
        cardMeta?.image_uris?.normal ||
        cardMeta?.image_uris?.large ||
        cardMeta?.card_faces?.[0]?.image_uris?.normal ||
        cardMeta?.card_faces?.[1]?.image_uris?.normal ||
        (tcgName !== 'one piece' ? await resolveMagicCardImageFromInventory({
          cardName: item.card_name,
          series: item.series,
        }) : '') ||
        buildFallbackCardImage(item.card_name, item.expansion || item.series || item.tcg || 'The Base TCG', item.tcg === 'One Piece' ? '#22c55e' : '#f59e0b')

      const smallImageUrl =
        resolvedImage ||
        cardMeta?.image_uris?.small ||
        cardMeta?.card_faces?.[0]?.image_uris?.small ||
        imageUrl

      const onePiecePrice = Number(
        (match && (match.market_price ?? match.inventory_price ?? match.price ?? match.prices?.usd ?? 0)) || 0,
      )

      const priceUsd = Number(cardMeta?.prices?.usd ?? onePiecePrice ?? 0)

      cards.push({
        id: item.id,
        name: String(item.card_name || '').trim(),
        source: 'inventory',
        inventory_id: item.id,
        quantity: Number(item.quantity || 0),
        stock_quantity: Number(item.quantity || 0),
        expansion: item.expansion || item.series || '',
        set_name: item.expansion || item.series || 'Inventario',
        series: item.series || '',
        tcg: item.tcg || 'Magic',
        image_url: imageUrl,
        image_small_url: smallImageUrl,
        image_uris: {
          normal: imageUrl,
          small: smallImageUrl,
          large: imageUrl,
        },
        price_usd: priceUsd,
        market_price: priceUsd,
        prices: {
          usd: priceUsd,
          eur: Number(cardMeta?.prices?.eur ?? 0),
          usd_foil: Number(cardMeta?.prices?.usd_foil ?? 0),
        },
      })
    }

    return res.json({ cards: cards.slice(0, 12) })
  } catch (error) {
    return res.status(500).json({ message: 'No se pudo buscar las cartas del inventario.', error: error.message })
  }
})

const reservePendingOrderStock = async (item, client = pool) => {
  if (!client) {
    return null
  }

  const quantity = Number(item.quantity || 1)
  const tableName = getInventoryTableForTcg(item.tcg)
  const matchColumn = getInventoryCardMatchQuery(item.tcg)
  const lookupName = String(item.name || item.item_name || '').trim()
  const inventoryId = Number(item.item_id ?? item.product_id ?? item.id ?? 0)

  if ((!lookupName && !inventoryId) || quantity <= 0) {
    return null
  }

  const targetTable = String(tableName)

  let rowResult
  if (inventoryId > 0) {
    rowResult = await client.query(`SELECT * FROM ${targetTable} WHERE id = $1 FOR UPDATE`, [inventoryId])
  } else {
    const safeName = lookupName.replace(/[%_]/g, '\\$&')
    const matchSql = `
      SELECT *
      FROM ${targetTable}
      WHERE LOWER(TRIM(${matchColumn})) = LOWER(TRIM($1))
         OR LOWER(TRIM(${matchColumn})) ILIKE LOWER('%' || TRIM($1) || '%')
      ORDER BY quantity DESC, id ASC
      LIMIT 1
      FOR UPDATE
    `

    rowResult = await client.query(matchSql, [safeName])
  }

  if (rowResult.rowCount === 0) {
    throw new Error(`No hay inventario disponible para ${lookupName || 'la carta seleccionada'}. Verifica que la carta exista en stock.`)
  }

  const inventoryRow = rowResult.rows[0]
  const currentQuantity = Number(inventoryRow.quantity || inventoryRow.stock || 0)
  const inventoryName = String(inventoryRow.card_name || inventoryRow.name || lookupName || 'Carta').trim()

  if (currentQuantity <= 0 || currentQuantity < quantity) {
    throw new Error(`Stock insuficiente para ${inventoryName}. Disponibles: ${currentQuantity}.`)
  }

  const stockColumn = targetTable === 'sealed_products' ? 'stock' : 'quantity'
  await client.query(`UPDATE ${targetTable} SET ${stockColumn} = ${stockColumn} - $1 WHERE id = $2`, [quantity, inventoryRow.id])

  return {
    inventory_table: targetTable,
    inventory_id: inventoryRow.id,
    inventory_name: inventoryName,
    available_before: currentQuantity,
  }
}

const findOrCreateCustomer = async ({ username = '', fullName = 'Cliente', email = '', phone = '' } = {}) => {
  if (!pool) {
    return null
  }

  const safeUsername = String(username || fullName || 'cliente').trim()
  const safeFullName = String(fullName || 'Cliente').trim() || 'Cliente'

  const existing = await pool.query('SELECT * FROM customers WHERE username = $1 OR full_name = $2 LIMIT 1', [safeUsername, safeFullName])
  if (existing.rowCount > 0) {
    return existing.rows[0]
  }

  const inserted = await pool.query(
    'INSERT INTO customers (username, full_name, email, phone) VALUES ($1, $2, $3, $4) RETURNING *',
    [safeUsername || `cliente-${Date.now()}`, safeFullName, String(email || '').trim(), String(phone || '').trim()],
  )

  return inserted.rows[0]
}

const resolvePendingPaymentItemImage = async (item = {}) => {
  if (!pool) {
    return item.image_url || item.image || item.image_small_url || item.image_small || ''
  }

  const inventoryTable = String(item.inventory_table || '').trim()
  const inventoryId = Number(item.inventory_id ?? item.product_id ?? 0)
  const fallbackImage = item.image_url || item.image || item.image_small_url || item.image_small || ''
  const tcgValue = String(item.tcg || '').trim().toLowerCase()
  const isMagicTcg = tcgValue === 'magic' || (!inventoryTable && !tcgValue)
  const isOnePieceTcg = tcgValue === 'one piece' || tcgValue === 'one_piece' || inventoryTable === 'one_piece_inventory_cards'

  if (!Number.isInteger(inventoryId) || inventoryId <= 0) {
    return fallbackImage
  }

  try {
    if (inventoryTable === 'sealed_products' || item.product_type === 'sealed_product') {
      const result = await pool.query('SELECT image_url FROM sealed_products WHERE id = $1 LIMIT 1', [inventoryId])
      return result.rows[0]?.image_url || fallbackImage
    }

    if (isOnePieceTcg) {
      const result = await pool.query(`
        SELECT COALESCE(
          op.card_image_url,
          tc.card_image_url,
          op.image_url,
          tc.image_url,
          oi.image_url
        ) AS image_url
        FROM one_piece_inventory_cards oi
        LEFT JOIN tcg_cards tc ON tc.id = oi.tcg_card_id
        LEFT JOIN op_cards op ON op.tcg_card_id = tc.id
        WHERE oi.id = $1
        LIMIT 1
      `, [inventoryId])
      return result.rows[0]?.image_url || fallbackImage
    }

    if (isMagicTcg) {
      const inventoryResult = await pool.query(
        'SELECT card_name, series, expansion FROM inventory_cards WHERE id = $1 LIMIT 1',
        [inventoryId],
      )

      const inventoryRow = inventoryResult.rows[0]
      const cardName = String(inventoryRow?.card_name || item.item_name || item.name || '').trim()
      const expansion = String(inventoryRow?.series || inventoryRow?.expansion || '').trim()

      if (!cardName) {
        return fallbackImage
      }

      const magicResult = await pool.query(
        `
          SELECT image_url, image_small_url, image_normal_url, image_large_url
          FROM magic_cards
          WHERE (
            LOWER(TRIM(COALESCE(card_name, name))) = LOWER(TRIM($1))
            OR LOWER(TRIM(name)) = LOWER(TRIM($1))
          )
          AND (
            LOWER(TRIM(COALESCE(series, ''))) = LOWER(TRIM($2))
            OR LOWER(TRIM(COALESCE(expansion, ''))) = LOWER(TRIM($2))
            OR LOWER(TRIM(COALESCE(set_code, ''))) = LOWER(TRIM($2))
            OR LOWER(TRIM(COALESCE(set_name, ''))) = LOWER(TRIM($2))
            OR LOWER(TRIM(COALESCE(collector_number, ''))) = LOWER(TRIM($2))
            OR $2 = ''
          )
          ORDER BY updated_at DESC NULLS LAST
          LIMIT 1
        `,
        [cardName, expansion],
      )

      return (
        magicResult.rows[0]?.image_url ||
        magicResult.rows[0]?.image_normal_url ||
        magicResult.rows[0]?.image_large_url ||
        magicResult.rows[0]?.image_small_url ||
        fallbackImage
      )
    }

    const result = await pool.query(`
      SELECT COALESCE(
        mc.image_normal_url,
        mc.image_large_url,
        mc.image_url,
        mc.image_small_url,
        tc.card_image_url,
        tc.image_url
      ) AS image_url
      FROM inventory_cards ic
      LEFT JOIN magic_cards mc
        ON LOWER(TRIM(COALESCE(mc.card_name, mc.name))) = LOWER(TRIM(ic.card_name))
      LEFT JOIN tcg_cards tc
        ON LOWER(TRIM(tc.name)) = LOWER(TRIM(ic.card_name))
      WHERE ic.id = $1
      ORDER BY mc.updated_at DESC NULLS LAST, tc.updated_at DESC NULLS LAST
      LIMIT 1
    `, [inventoryId])

    return result.rows[0]?.image_url || fallbackImage
  } catch (error) {
    return fallbackImage
  }
}

const getPendingPayments = async () => {
  if (!pool) {
    return []
  }

  const result = await pool.query(`
    SELECT a.*, (
      SELECT json_agg(ai)
      FROM apartado_items ai
      WHERE ai.apartado_id = a.id
    ) AS items
    FROM apartados a
    WHERE a.status = 'pending_payment'
    ORDER BY a.created_at DESC
  `)

  const rows = await Promise.all(result.rows.map(async (order) => {
    const itemRows = Array.isArray(order.items) ? order.items : []
    const itemsWithImages = await Promise.all(itemRows.map(async (item) => {
      const imageUrl = await resolvePendingPaymentItemImage(item)
      return {
        ...item,
        image_url: imageUrl || item.image_url || '',
        image: imageUrl || item.image || '',
        image_small_url: item.image_small_url || imageUrl || '',
        image_small: item.image_small || imageUrl || '',
      }
    }))

    return {
      ...order,
      items: itemsWithImages,
    }
  }))

  return rows
}

app.get('/api/admin/sales', async (req, res) => {
  if (!pool) {
    return res.json([])
  }

  try {
    const salesResult = await pool.query(`
      SELECT s.*, (
        SELECT json_agg(si)
        FROM sale_items si
        WHERE si.sale_id = s.id
      ) AS items
      FROM sales s
      ORDER BY s.sale_date DESC
      LIMIT 50
    `)

    return res.json(salesResult.rows)
  } catch (error) {
    return res.status(500).json({ message: 'No se pudo consultar las ventas.', error: error.message })
  }
})

app.get('/api/admin/pending-payments', async (req, res) => {
  try {
    const rows = await getPendingPayments()
    return res.json(rows)
  } catch (error) {
    return res.status(500).json({ message: 'No se pudo consultar los pagos pendientes.', error: error.message })
  }
})

app.post('/api/admin/pending-payments', async (req, res) => {
  if (!pool) {
    return res.status(400).json({ message: 'La base de datos no está activa.' })
  }

  const { items = [], customer_name = 'Cliente', requested_by = '', payment_method = 'efectivo', payment_code = '', currency = 'USD', notes = '' } = req.body || {}

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ message: 'Debes agregar al menos un artículo al apartado.' })
  }

  const client = await pool.connect()

  try {
    await client.query('BEGIN')

    const totalAmount = items.reduce((sum, item) => {
      const quantity = Number(item.quantity || 1)
      const unitPrice = Number(item.unit_price || item.price || 0)
      return sum + quantity * unitPrice
    }, 0)

    const customer = await findOrCreateCustomer({
      username: String(requested_by || customer_name || 'cliente').trim(),
      fullName: String(customer_name || 'Cliente').trim(),
    })

    const orderResult = await client.query(
      'INSERT INTO apartados (customer_id, customer_name, requested_by, total_amount, currency, payment_method, payment_code, status, notes) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *',
      [customer?.id || null, String(customer_name || 'Cliente').trim(), String(requested_by || customer_name || 'Cliente').trim(), Number(totalAmount).toFixed(2), String(currency || 'USD').toUpperCase(), String(payment_method || 'efectivo').trim(), String(payment_code || '').trim(), 'pending_payment', String(notes || '').trim()],
    )

    const order = orderResult.rows[0]
    const insertedItems = []

    for (const item of items) {
      const quantity = Number(item.quantity || 1)
      const unitPrice = Number(item.unit_price || item.price || 0)
      const subtotal = quantity * unitPrice
      const tcgValue = String(item.tcg || item.source || 'Magic').trim() || 'Magic'
      const itemType = String(item.item_type || item.type || 'card').trim() || 'card'
      const productType = String(item.product_type || item.item_type || item.type || 'card').trim() || 'card'
      const rawProductId = item.product_id ?? item.productId ?? item.item_id ?? item.id ?? null
      const productId = rawProductId === null || rawProductId === undefined || rawProductId === ''
        ? null
        : String(rawProductId).trim()

      const inventoryInfo = await reservePendingOrderStock({
        name: String(item.name || item.item_name || '').trim(),
        item_id: rawProductId,
        quantity,
        tcg: tcgValue,
      }, client)

      if (!inventoryInfo) {
        throw new Error(`No se pudo validar el stock para ${String(item.name || item.item_name || 'artículo')}.`)
      }

      const itemNameToStore = String(inventoryInfo.inventory_name || item.name || item.item_name || 'Carta').trim()
      const selectedInventoryId = Number.isFinite(Number(inventoryInfo.inventory_id)) ? Number(inventoryInfo.inventory_id) : null
      const resolvedProductId = selectedInventoryId !== null ? String(selectedInventoryId) : productId

      const itemResult = await client.query(
        'INSERT INTO apartado_items (apartado_id, item_name, item_type, product_type, product_id, quantity, unit_price, subtotal, currency, tcg, inventory_table, inventory_id) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING *',
        [
          order.id,
          itemNameToStore,
          itemType,
          productType,
          resolvedProductId,
          quantity,
          Number(unitPrice).toFixed(2),
          Number(subtotal).toFixed(2),
          String(currency || 'USD').toUpperCase(),
          tcgValue,
          inventoryInfo.inventory_table,
          selectedInventoryId,
        ],
      )

      insertedItems.push(itemResult.rows[0])
    }

    await client.query('COMMIT')

    return res.status(200).json({ ok: true, order, items: insertedItems, message: 'Solicitud de apartado registrada correctamente.' })
  } catch (error) {
    await client.query('ROLLBACK').catch(() => { })
    return res.status(400).json({
      message: error?.message || 'No se pudo registrar el apartado con pago pendiente.',
      error: error?.message || 'No se pudo registrar el apartado con pago pendiente.',
    })
  } finally {
    client.release()
  }
})

app.post('/api/admin/pending-payments/:id/finalize', async (req, res) => {
  if (!pool) {
    return res.status(400).json({ message: 'La base de datos no está activa.' })
  }

  const orderId = Number(req.params.id)

  if (!Number.isInteger(orderId) || orderId <= 0) {
    return res.status(400).json({ message: 'El ID del pedido es inválido.' })
  }

  const client = await pool.connect()

  try {
    await client.query('BEGIN')

    const orderResult = await client.query('SELECT * FROM apartados WHERE id = $1 FOR UPDATE', [orderId])
    if (orderResult.rowCount === 0) {
      return res.status(404).json({ message: 'No se encontró el pedido pendiente.' })
    }

    const order = orderResult.rows[0]
    if (String(order.status).toLowerCase() === 'paid') {
      return res.status(409).json({ message: 'Este pedido ya fue pagado y finalizado.' })
    }

    const itemsResult = await client.query('SELECT * FROM apartado_items WHERE apartado_id = $1 ORDER BY id ASC', [orderId])

    const saleResult = await client.query(
      'INSERT INTO sales (customer_name, total_amount, currency, payment_method, payment_code, status, notes) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *',
      [String(order.customer_name || 'Cliente').trim(), Number(order.total_amount || 0).toFixed(2), String(order.currency || 'USD').toUpperCase(), String(order.payment_method || 'efectivo').trim(), String(order.payment_code || '').trim(), 'completed', String(order.notes || '').trim()],
    )

    const sale = saleResult.rows[0]
    const insertedSaleItems = []

    for (const item of itemsResult.rows) {
      const itemType = String(item.item_type || 'card').trim()
      const quantity = Number(item.quantity || 1)
      const itemName = String(item.item_name || 'Carta').trim()

      const saleItemResult = await client.query(
        'INSERT INTO sale_items (sale_id, item_name, item_type, quantity, unit_price, subtotal, currency) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *',
        [
          sale.id,
          itemName,
          itemType,
          quantity,
          Number(item.unit_price || 0).toFixed(2),
          Number(item.subtotal || 0).toFixed(2),
          String(item.currency || 'USD').toUpperCase(),
        ],
      )
      insertedSaleItems.push(saleItemResult.rows[0])
    }

    await client.query('UPDATE apartados SET status = $1, paid_at = NOW() WHERE id = $2', ['paid', orderId])
    await client.query('COMMIT')

    return res.status(200).json({ ok: true, order, sale, items: insertedSaleItems })
  } catch (error) {
    await client.query('ROLLBACK').catch(() => { })
    return res.status(500).json({ message: 'No se pudo finalizar el pago del pedido.', error: error.message })
  } finally {
    client.release()
  }
})

app.delete('/api/admin/pending-payments/:id', async (req, res) => {
  if (!pool) {
    return res.status(400).json({ message: 'La base de datos no está activa.' })
  }

  const orderId = Number(req.params.id)

  if (!Number.isInteger(orderId) || orderId <= 0) {
    return res.status(400).json({ message: 'El ID del pedido es inválido.' })
  }

  const client = await pool.connect()

  try {
    await client.query('BEGIN')

    const orderResult = await client.query('SELECT * FROM apartados WHERE id = $1 FOR UPDATE', [orderId])
    if (orderResult.rowCount === 0) {
      return res.status(404).json({ message: 'No se encontró el pedido pendiente.' })
    }

    const order = orderResult.rows[0]
    if (String(order.status).toLowerCase() === 'paid') {
      return res.status(409).json({ message: 'No puedes eliminar un pedido que ya fue pagado.' })
    }

    if (String(order.status).toLowerCase() === 'cancelled') {
      return res.status(409).json({ message: 'Este pedido ya fue cancelado.' })
    }

    const itemsResult = await client.query('SELECT * FROM apartado_items WHERE apartado_id = $1 ORDER BY id ASC', [orderId])

    for (const item of itemsResult.rows) {
      const inventoryTable = String(item.inventory_table || '').trim()
      const inventoryId = Number(item.inventory_id)
      const quantity = Number(item.quantity || 1)

      if (!inventoryTable || !Number.isInteger(inventoryId) || inventoryId <= 0) {
        continue
      }

      const allowedTables = new Set(['inventory_cards', 'one_piece_inventory_cards', 'sealed_products'])
      if (!allowedTables.has(inventoryTable)) {
        continue
      }

      const stockColumn = inventoryTable === 'sealed_products' ? 'stock' : 'quantity'
      await client.query(`UPDATE ${inventoryTable} SET ${stockColumn} = ${stockColumn} + $1 WHERE id = $2`, [quantity, inventoryId])
    }

    await client.query('DELETE FROM apartado_items WHERE apartado_id = $1', [orderId])
    await client.query('DELETE FROM apartados WHERE id = $1', [orderId])
    await client.query('COMMIT')

    return res.status(200).json({ ok: true, message: 'Pago pendiente eliminado correctamente.' })
  } catch (error) {
    await client.query('ROLLBACK').catch(() => { })
    return res.status(500).json({ message: 'No se pudo eliminar el pago pendiente.', error: error.message })
  } finally {
    client.release()
  }
})

app.post('/api/admin/sales', async (req, res) => {
  if (!pool) {
    return res.status(400).json({ message: 'La base de datos no está activa.' })
  }

  const { items = [], customer_name = 'Cliente', seller_name = '', seller_username = '', payment_method = 'efectivo', payment_code = '', currency = 'USD', notes = '' } = req.body || {}

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ message: 'Debes agregar al menos un artículo a la venta.' })
  }

  try {
    const totalAmount = items.reduce((sum, item) => {
      const quantity = Number(item.quantity || 1)
      const unitPrice = Number(item.unit_price || item.price || 0)
      return sum + quantity * unitPrice
    }, 0)

    const saleCustomerName = String(seller_name || seller_username || customer_name || 'Cliente').trim() || 'Cliente'

    const saleResult = await pool.query(
      'INSERT INTO sales (customer_name, total_amount, currency, payment_method, payment_code, status, notes) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *',
      [saleCustomerName, Number(totalAmount).toFixed(2), String(currency || 'USD').toUpperCase(), String(payment_method || 'efectivo').trim(), String(payment_code || '').trim(), 'completed', String(notes || '').trim()],
    )

    const sale = saleResult.rows[0]
    const insertedItems = []

    for (const item of items) {
      const quantity = Number(item.quantity || 1)
      const unitPrice = Number(item.unit_price || item.price || 0)
      const subtotal = quantity * unitPrice

      const itemResult = await pool.query(
        'INSERT INTO sale_items (sale_id, item_name, item_type, quantity, unit_price, subtotal, currency) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *',
        [sale.id, String(item.name || 'Carta').trim(), String(item.type || 'card').trim(), quantity, Number(unitPrice).toFixed(2), Number(subtotal).toFixed(2), String(currency || 'USD').toUpperCase()],
      )
      insertedItems.push(itemResult.rows[0])
    }

    return res.status(201).json({ ok: true, sale, items: insertedItems })
  } catch (error) {
    return res.status(500).json({ message: 'No se pudo registrar la venta.', error: error.message })
  }
})

app.post('/api/sales', async (req, res) => {
  const { productId, quantity = 1 } = req.body

  if (!productId) {
    return res.status(400).json({ message: 'productId is required' })
  }

  const parsedQuantity = Number(quantity)
  if (!Number.isFinite(parsedQuantity) || parsedQuantity < 1) {
    return res.status(400).json({ message: 'quantity must be greater than 0' })
  }

  const inventory = [...inMemoryInventory]
  const product = inventory.find((item) => Number(item.id) === Number(productId))

  if (!product) {
    return res.status(404).json({ message: 'Product not found' })
  }

  if (product.stock < parsedQuantity) {
    return res.status(400).json({ message: 'Not enough stock available' })
  }

  const updatedInventory = inventory.map((item) =>
    Number(item.id) === Number(productId)
      ? { ...item, stock: Number(item.stock) - parsedQuantity }
      : item,
  )

  inMemoryInventory = updatedInventory

  const saleTotal = Number(product.price) * parsedQuantity
  const newSale = {
    id: Date.now(),
    name: product.name,
    quantity: parsedQuantity,
    total: saleTotal,
    tcg: product.tcg,
  }

  inMemorySales = [newSale, ...inMemorySales]

  if (pool) {
    try {
      await pool.query('UPDATE inventory SET stock_quantity = stock_quantity - $1 WHERE product_id = $2', [
        parsedQuantity,
        productId,
      ])
    } catch (error) {
      console.warn('Database sale update failed.', error.message)
    }
  }

  res.status(201).json({
    success: true,
    sale: newSale,
    inventory: updatedInventory,
    sales: inMemorySales,
  })
})

const startServer = async () => {
  try {
    await ensureAuthSeed()
    await ensureCoreTables()
    app.listen(port, '0.0.0.0', () => {
      console.log(`The Base TCG API running on http://0.0.0.0:${port}`)
      console.log(`Network access enabled at http://<TU_IP_LOCAL>:${port}`)
    })
  } catch (error) {
    console.error('Database initialization failed.', error)
    process.exit(1)
  }
}

startServer()
