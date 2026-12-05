const OPTCG_API_BASE = 'https://www.optcgapi.com'
const OPTCG_ENDPOINTS = {
  sets: `${OPTCG_API_BASE}/api/allSets/`,
  setCards: `${OPTCG_API_BASE}/api/allSetCards/`,
  starter: `${OPTCG_API_BASE}/api/allSTCards/`,
  promos: `${OPTCG_API_BASE}/api/allPromos/`,
}

const normalizeText = (value, fallback = '') => {
  const text = String(value ?? '').trim()
  return text || fallback
}

const normalizeNumber = (value, fallback = 0) => {
  const number = Number(value ?? fallback)
  return Number.isFinite(number) ? number : fallback
}

const normalizeDateValue = (value) => {
  const raw = normalizeText(value, '')
  if (!raw) return ''

  const isoCandidate = /^\d{4}-\d{2}-\d{2}$/.test(raw)
  if (isoCandidate) return raw

  const usDateCandidate = /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(raw)
  if (usDateCandidate) {
    const [month, day, year] = raw.split('/')
    const normalized = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    const date = new Date(`${normalized}T00:00:00Z`)
    return Number.isNaN(date.getTime()) ? '' : normalized
  }

  const date = new Date(raw)
  if (Number.isNaN(date.getTime())) return ''

  return date.toISOString().slice(0, 10)
}

const normalizeCardName = (value) => normalizeText(value, 'Unnamed card')

const extractCardsFromPayload = (payload) => {
  if (!payload) return []
  if (Array.isArray(payload)) return payload
  if (Array.isArray(payload.cards)) return payload.cards
  if (Array.isArray(payload.data)) return payload.data
  if (Array.isArray(payload.results)) return payload.results
  if (Array.isArray(payload.items)) return payload.items
  if (Array.isArray(payload.list)) return payload.list
  if (payload.card) return [payload.card]
  if (payload.data && typeof payload.data === 'object') return [payload.data]
  return []
}

const buildCatalogCardIdentity = (rawCard = {}) => {
  const setId = normalizeText(rawCard.set_id || rawCard.set || rawCard.expansion || '').toUpperCase()
  const cardName = normalizeText(rawCard.card_name || rawCard.name || rawCard.title || '').toLowerCase()
  const cardCode = normalizeText(rawCard.card_code || rawCard.card_image_id || rawCard.card_set_id || rawCard.card_id || rawCard.id || '').toUpperCase()
  const rarity = normalizeText(rawCard.rarity || rawCard.card_rarity || '').toLowerCase()
  const type = normalizeText(rawCard.card_type || rawCard.type || rawCard.category || '').toLowerCase()

  return [setId, cardName, cardCode || rarity || type].filter(Boolean).join('|')
}

const normalizeCatalogCard = (rawCard = {}) => {
  const cardName = normalizeCardName(rawCard.card_name || rawCard.name || rawCard.title)
  const setName = normalizeText(rawCard.set_name || rawCard.set || rawCard.expansion || 'One Piece')
  const setId = normalizeText(rawCard.set_id || rawCard.set || rawCard.expansion || '')
  const rarity = normalizeText(rawCard.rarity || rawCard.card_rarity || 'Unknown')
  const type = normalizeText(rawCard.card_type || rawCard.type || rawCard.category || 'card')
  const cardSetId = normalizeText(rawCard.card_code || rawCard.card_image_id || rawCard.card_set_id || rawCard.id || rawCard.card_id || rawCard.card_code || '')
  const imageUrl = normalizeText(rawCard.card_image || rawCard.image_url || rawCard.image || rawCard.img || rawCard.card_image_url || '')
  const text = normalizeText(rawCard.card_text || rawCard.oracle_text || rawCard.effect || rawCard.description || '')
  const cardCost = normalizeText(rawCard.card_cost || rawCard.cost || '')
  const cardPower = normalizeText(rawCard.card_power || rawCard.power || '')
  const subTypes = normalizeText(rawCard.sub_types || rawCard.subtypes || rawCard.subTypes || '')
  const attribute = normalizeText(rawCard.attribute || rawCard.element || '')
  const dateScraped = normalizeDateValue(rawCard.date_scraped || rawCard.date || '')
  const identityKey = buildCatalogCardIdentity(rawCard)
  const externalId = cardSetId ? `${setId}-${cardSetId}`.replace(/-+/g, '-') : identityKey

  return {
    tcg: 'OP',
    external_id: externalId || `${setId}-${cardName}`,
    name: cardName,
    set_id: setId,
    set_name: setName,
    rarity,
    category: type,
    card_type: type,
    card_text: text,
    card_cost: cardCost,
    card_power: cardPower,
    sub_types: subTypes,
    attribute,
    date_scraped: dateScraped,
    card_image_id: cardSetId,
    card_image_url: imageUrl,
    market_price: normalizeNumber(rawCard.market_price ?? rawCard.price ?? rawCard.inventory_price ?? 0, 0),
    price: normalizeNumber(rawCard.market_price ?? rawCard.price ?? rawCard.inventory_price ?? 0, 0),
    oracle_text: text,
    type_line: type,
    identity_key: identityKey,
    raw: rawCard,
  }
}

const requestOptcgEndpoint = async (url) => {
  const response = await fetch(url, {
    headers: {
      'User-Agent': 'TheBaseTCG/1.0',
      Accept: 'application/json',
    },
  })

  if (!response.ok) {
    throw new Error(`OPTCG API error (${response.status}) en ${url}`)
  }

  return response.json()
}

const fetchSetsFromApi = async () => {
  const payload = await requestOptcgEndpoint(OPTCG_ENDPOINTS.sets)
  return extractCardsFromPayload(payload)
}

const fetchStarterCardsFromApi = async () => {
  const payload = await requestOptcgEndpoint(OPTCG_ENDPOINTS.starter)
  return extractCardsFromPayload(payload).map(normalizeCatalogCard)
}

const fetchAllSetCardsFromApi = async () => {
  const payload = await requestOptcgEndpoint(OPTCG_ENDPOINTS.setCards)
  return extractCardsFromPayload(payload).map(normalizeCatalogCard)
}

const fetchPromoCardsFromApi = async () => {
  const payload = await requestOptcgEndpoint(OPTCG_ENDPOINTS.promos)
  return extractCardsFromPayload(payload).map(normalizeCatalogCard)
}

const fetchAllCardsFromApi = async () => {
  const [setCards, starterCards, allSetCards, promoCards] = await Promise.all([
    fetchSetsFromApi(),
    fetchStarterCardsFromApi(),
    fetchAllSetCardsFromApi(),
    fetchPromoCardsFromApi(),
  ])

  const setMetadataById = new Map(
    setCards.map((setEntry) => {
      const setId = normalizeText(setEntry?.set_id || setEntry?.id || setEntry?.code || setEntry?.set || '').toUpperCase()
      const setName = normalizeText(setEntry?.set_name || setEntry?.name || setEntry?.set || 'One Piece')
      return [setId, { setId, setName }]
    }),
  )

  const normalizedCards = [...starterCards, ...allSetCards, ...promoCards].map((card) => {
    const setId = normalizeText(card.set_id || card.set || card.expansion || '').toUpperCase()
    const setMetadata = setMetadataById.get(setId)
    const enriched = {
      ...card,
      set_id: setId || card.set_id,
      set_name: normalizeText(card.set_name || card.set || setMetadata?.setName || card.expansion || 'One Piece'),
    }
    return normalizeCatalogCard(enriched)
  })

  const byIdentity = new Map()
  for (const card of normalizedCards) {
    const key = card.identity_key || card.external_id
    if (!byIdentity.has(key)) {
      byIdentity.set(key, card)
    }
  }

  return [...byIdentity.values()].sort((a, b) => a.name.localeCompare(b.name) || (a.set_id || '').localeCompare(b.set_id || ''))
}

const fetchCardsFromApi = async (query = '') => {
  const term = normalizeText(query, '').toLowerCase()
  const cards = await fetchAllCardsFromApi()

  if (!term) {
    return cards
  }

  return cards.filter((card) => {
    const haystack = [card.name, card.set_name, card.rarity, card.set_id, card.external_id].join(' ').toLowerCase()
    return haystack.includes(term)
  })
}

const fetchCardByIdFromApi = async (cardId) => {
  const id = normalizeText(cardId, '')
  if (!id) return null

  const cards = await fetchAllCardsFromApi()
  const card = cards.find((item) => item.external_id === id || item.card_image_id === id || item.name === id)
  return card || null
}

const fetchCardsIndexFromApi = async () => {
  const cards = await fetchAllCardsFromApi()
  return cards.map((card) => ({
    id: card.external_id,
    name: card.name,
    set_id: card.set_id,
    set_name: card.set_name,
    rarity: card.rarity,
    card_image_id: card.card_image_id,
    image_url: card.card_image_url,
  }))
}

const fetchSetCardsFromApi = async (setId) => {
  const normalizedSetId = normalizeText(setId, '')
  if (!normalizedSetId) return []

  const cards = await fetchAllCardsFromApi()
  return cards.filter((card) => card.set_id === normalizedSetId)
}

const fetchCardPriceHistoryFromApi = async () => {
  return []
}

const fetchImageFromApi = async (cardId) => {
  const card = await fetchCardByIdFromApi(cardId)
  return card?.card_image_url || null
}

const mapDbCardRowToCatalogCard = (row = {}) => {
  const name = normalizeText(row.name || row.card_name || 'Unnamed card')
  const setId = normalizeText(row.set_id || row.set || row.expansion || '')
  const setName = normalizeText(row.set_name || row.set || row.expansion || setId || 'One Piece')
  const price = normalizeNumber(row.market_price ?? row.price ?? row.inventory_price ?? 0, 0)
  const inventoryQuantity = Number(row.inventory_quantity ?? row.quantity ?? 0)

  return {
    id: row.id,
    tcg: row.tcg || 'OP',
    external_id: row.external_id || `op-${row.id}`,
    name,
    set: setId || setName,
    set_id: setId,
    set_name: setName,
    rarity: normalizeText(row.rarity, 'Unknown'),
    category: normalizeText(row.category || row.card_type || 'card', 'card'),
    card_type: normalizeText(row.card_type || row.category || 'card', 'card'),
    type_line: normalizeText(row.card_type || row.category || 'card', 'card'),
    card_text: normalizeText(row.card_text || row.oracle_text || row.effect || '', ''),
    oracle_text: normalizeText(row.card_text || row.oracle_text || row.effect || '', ''),
    card_cost: normalizeText(row.card_cost || '', ''),
    card_power: normalizeText(row.card_power || '', ''),
    sub_types: normalizeText(row.sub_types || '', ''),
    attribute: normalizeText(row.attribute || '', ''),
    date_scraped: normalizeText(row.date_scraped || '', ''),
    card_image_id: normalizeText(row.card_image_id || row.external_id || '', ''),
    card_image_url: normalizeText(row.card_image_url || row.image_url || '', ''),
    image_url: normalizeText(row.card_image_url || row.image_url || '', ''),
    price,
    market_price: price,
    prices: { usd: price },
    quantity: inventoryQuantity,
    stock: inventoryQuantity,
    inventory_quantity: inventoryQuantity,
    raw: row,
  }
}

const fetchCatalogCardsFromDb = async (pool, query = '') => {
  if (!pool) {
    return []
  }

  const search = normalizeText(query, '').trim()
  const normalizedSearch = search ? `%${search.toLowerCase()}%` : null

  const result = await pool.query(`
    WITH matched_inventory AS (
      SELECT o.*, i.quantity AS inventory_quantity, i.tcg_card_id AS inventory_tcg_card_id
      FROM op_cards o
      INNER JOIN one_piece_inventory_cards i ON o.tcg_card_id = i.tcg_card_id
      WHERE i.quantity > 0
        ${search ? `AND (
          LOWER(o.name) LIKE $1
          OR LOWER(COALESCE(o.set_id, '')) LIKE $1
          OR LOWER(COALESCE(o.set_name, '')) LIKE $1
          OR LOWER(COALESCE(o.rarity, '')) LIKE $1
        )` : ''}

      UNION ALL

      SELECT o.*, i.quantity AS inventory_quantity, i.tcg_card_id AS inventory_tcg_card_id
      FROM op_cards o
      INNER JOIN one_piece_inventory_cards i
        ON LOWER(REGEXP_REPLACE(REGEXP_REPLACE(TRIM(COALESCE(i.name, '')), E'\\s*\\([^)]*\\)', '', 'g'), E'\\s+', ' ', 'g'))
           = LOWER(REGEXP_REPLACE(REGEXP_REPLACE(TRIM(COALESCE(o.name, '')), E'\\s*\\([^)]*\\)', '', 'g'), E'\\s+', ' ', 'g'))
       AND LOWER(REGEXP_REPLACE(COALESCE(i.set_id, i.expansion, ''), '[^a-z0-9]', '', 'g'))
           = LOWER(REGEXP_REPLACE(COALESCE(o.set_id, ''), '[^a-z0-9]', '', 'g'))
      WHERE i.quantity > 0
        AND i.tcg_card_id IS NULL
        ${search ? `AND (
          LOWER(o.name) LIKE $1
          OR LOWER(COALESCE(o.set_id, '')) LIKE $1
          OR LOWER(COALESCE(o.set_name, '')) LIKE $1
          OR LOWER(COALESCE(o.rarity, '')) LIKE $1
        )` : ''}
    )
    SELECT *
    FROM matched_inventory
    ORDER BY id ASC
  `, normalizedSearch ? [normalizedSearch, normalizedSearch] : [])

  return result.rows.map(mapDbCardRowToCatalogCard)
}

const resolveClientOnePieceInventory = async (pool, query = '') => {
  if (pool) {
    return fetchCatalogCardsFromDb(pool, query)
  }

  return fetchAllCardsFromApi()
}

const listOnePieceInventory = async (pool) => {
  if (!pool) return []
  const result = await pool.query(`
    WITH matched_inventory AS (
      SELECT i.*, o.id AS op_catalog_id, o.tcg AS op_tcg, o.external_id AS op_external_id, o.name AS op_name,
             o.set_id AS op_set_id, o.set_name AS op_set_name, o.rarity AS op_rarity, o.category AS op_category,
             o.card_type AS op_card_type, o.card_text AS op_card_text, o.card_cost AS op_card_cost,
             o.card_power AS op_card_power, o.sub_types AS op_sub_types, o.attribute AS op_attribute,
             o.card_image_id AS op_card_image_id, o.card_image_url AS op_card_image_url,
             o.market_price AS op_market_price, o.date_scraped AS op_date_scraped
      FROM one_piece_inventory_cards i
      INNER JOIN op_cards o ON o.tcg_card_id = i.tcg_card_id
      WHERE i.quantity > 0

      UNION ALL

      SELECT i.*, o.id AS op_catalog_id, o.tcg AS op_tcg, o.external_id AS op_external_id, o.name AS op_name,
             o.set_id AS op_set_id, o.set_name AS op_set_name, o.rarity AS op_rarity, o.category AS op_category,
             o.card_type AS op_card_type, o.card_text AS op_card_text, o.card_cost AS op_card_cost,
             o.card_power AS op_card_power, o.sub_types AS op_sub_types, o.attribute AS op_attribute,
             o.card_image_id AS op_card_image_id, o.card_image_url AS op_card_image_url,
             o.market_price AS op_market_price, o.date_scraped AS op_date_scraped
      FROM one_piece_inventory_cards i
      INNER JOIN op_cards o
        ON LOWER(REGEXP_REPLACE(REGEXP_REPLACE(TRIM(COALESCE(i.name, '')), E'\\s*\\([^)]*\\)', '', 'g'), E'\\s+', ' ', 'g'))
           = LOWER(REGEXP_REPLACE(REGEXP_REPLACE(TRIM(COALESCE(o.name, '')), E'\\s*\\([^)]*\\)', '', 'g'), E'\\s+', ' ', 'g'))
       AND LOWER(REGEXP_REPLACE(COALESCE(i.set_id, i.expansion, ''), '[^a-z0-9]', '', 'g'))
           = LOWER(REGEXP_REPLACE(COALESCE(o.set_id, ''), '[^a-z0-9]', '', 'g'))
      WHERE i.quantity > 0
        AND i.tcg_card_id IS NULL
    )
    SELECT *
    FROM matched_inventory
    ORDER BY COALESCE(op_name, name, 'Unnamed card') ASC
  `)

  return result.rows.map((row) => {
    const catalogName = normalizeText(row.op_name || row.name || row.card_name || 'Unnamed card')
    const catalogSetId = normalizeText(row.op_set_id || row.set_id || row.expansion || '')
    const catalogSetName = normalizeText(row.op_set_name || row.set_name || row.expansion || catalogSetId || 'One Piece')
    const catalogRarity = normalizeText(row.op_rarity || row.rarity || 'Unknown')
    const catalogExternalId = normalizeText(row.op_external_id || row.external_id || row.card_code || '')
    const catalogCode = normalizeText(row.card_code || row.op_card_image_id || catalogExternalId || '')
    const catalogImageId = normalizeText(row.op_card_image_id || row.card_image_id || catalogExternalId || '')
    const catalogImageUrl = normalizeText(row.op_card_image_url || row.card_image_url || '')
    const catalogMarketPrice = normalizeNumber(row.op_market_price ?? row.market_price ?? 0, 0)

    return {
      ...row,
      id: row.id,
      tcg: 'One Piece',
      tcg_card_id: Number(row.tcg_card_id ?? row.op_catalog_id ?? 0),
      name: catalogName,
      set_id: catalogSetId,
      set_name: catalogSetName,
      rarity: catalogRarity,
      external_id: catalogExternalId,
      card_code: catalogCode,
      card_image_id: catalogImageId,
      card_image_url: catalogImageUrl,
      market_price: catalogMarketPrice,
      quantity: Number(row.quantity ?? 0),
      stock: Number(row.quantity ?? 0),
      source: row.op_catalog_id ? 'op_cards' : 'inventory',
    }
  })
}

const upsertOnePieceInventoryItem = async (pool, payload = {}) => {
  if (!pool) {
    throw new Error('Pool de PostgreSQL no disponible para inventario OP.')
  }

  const tcgCardId = Number(payload.tcg_card_id ?? payload.tcgCardId ?? 0)
  if (!tcgCardId) {
    throw new Error('tcg_card_id es obligatorio para registrar el inventario de One Piece.')
  }

  const quantity = Number(payload.quantity ?? 0)
  const condition = normalizeText(payload.condition, 'NM')
  const language = normalizeText(payload.language, 'EN')
  const cost = normalizeNumber(payload.cost ?? 0, 0)
  const salePrice = normalizeNumber(payload.sale_price ?? payload.salePrice ?? 0, 0)
  const status = normalizeText(payload.status, 'ACTIVE')
  const name = normalizeText(payload.name || payload.card_name || payload.cardName || '')
  const setId = normalizeText(payload.set_id || payload.setId || payload.expansion || '')
  const setName = normalizeText(payload.set_name || payload.setName || payload.set || '')
  const externalId = normalizeText(payload.external_id || payload.externalId || payload.card_code || payload.cardCode || '')
  const cardCode = normalizeText(payload.card_code || payload.cardCode || externalId || '')
  const rarity = normalizeText(payload.rarity || payload.card_rarity || 'Unknown')

  const result = await pool.query(`
    INSERT INTO one_piece_inventory_cards (
      tcg_card_id,
      name,
      set_id,
      set_name,
      external_id,
      card_code,
      rarity,
      quantity,
      condition,
      language,
      cost,
      sale_price,
      status
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
    ON CONFLICT (tcg_card_id)
    DO UPDATE SET
      name = EXCLUDED.name,
      set_id = EXCLUDED.set_id,
      set_name = EXCLUDED.set_name,
      external_id = EXCLUDED.external_id,
      card_code = EXCLUDED.card_code,
      rarity = EXCLUDED.rarity,
      quantity = EXCLUDED.quantity,
      condition = EXCLUDED.condition,
      language = EXCLUDED.language,
      cost = EXCLUDED.cost,
      sale_price = EXCLUDED.sale_price,
      status = EXCLUDED.status,
      updated_at = CURRENT_TIMESTAMP
    RETURNING *
  `, [
    tcgCardId,
    name,
    setId,
    setName,
    externalId,
    cardCode,
    rarity,
    quantity,
    condition,
    language,
    cost,
    salePrice,
    status,
  ])

  return result.rows[0]
}

const syncAllOpCards = async (pool) => {
  if (!pool) {
    throw new Error('Pool de PostgreSQL no disponible para sincronizar OP cards.')
  }

  const cards = await fetchAllCardsFromApi()
  const synced = []

  for (const card of cards) {
    const tcgResult = await pool.query(`
      INSERT INTO tcg_cards (
        tcg,
        external_id,
        name,
        set_id,
        set_name,
        rarity,
        category,
        card_type,
        card_text,
        card_cost,
        card_power,
        sub_types,
        attribute,
        date_scraped,
        card_image_id,
        card_image_url,
        market_price,
        updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, CURRENT_TIMESTAMP)
      ON CONFLICT (tcg, external_id)
      DO UPDATE SET
        name = EXCLUDED.name,
        set_id = EXCLUDED.set_id,
        set_name = EXCLUDED.set_name,
        rarity = EXCLUDED.rarity,
        category = EXCLUDED.category,
        card_type = EXCLUDED.card_type,
        card_text = EXCLUDED.card_text,
        card_cost = EXCLUDED.card_cost,
        card_power = EXCLUDED.card_power,
        sub_types = EXCLUDED.sub_types,
        attribute = EXCLUDED.attribute,
        date_scraped = EXCLUDED.date_scraped,
        card_image_id = EXCLUDED.card_image_id,
        card_image_url = EXCLUDED.card_image_url,
        market_price = EXCLUDED.market_price,
        updated_at = CURRENT_TIMESTAMP
      RETURNING *
    `, [
      card.tcg,
      card.external_id,
      card.name,
      card.set_id,
      card.set_name,
      card.rarity,
      card.category,
      card.card_type,
      card.card_text,
      card.card_cost,
      card.card_power,
      card.sub_types,
      card.attribute,
      card.date_scraped || null,
      card.card_image_id,
      card.card_image_url,
      card.market_price,
    ])

    const tcgCard = tcgResult.rows[0]

    const opCardResult = await pool.query(`
      INSERT INTO op_cards (
        tcg_card_id,
        tcg,
        external_id,
        name,
        set_id,
        set_name,
        rarity,
        category,
        card_type,
        card_text,
        card_cost,
        card_power,
        sub_types,
        attribute,
        date_scraped,
        card_image_id,
        card_image_url,
        market_price,
        updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, CURRENT_TIMESTAMP)
      ON CONFLICT (tcg, external_id)
      DO UPDATE SET
        tcg_card_id = EXCLUDED.tcg_card_id,
        name = EXCLUDED.name,
        set_id = EXCLUDED.set_id,
        set_name = EXCLUDED.set_name,
        rarity = EXCLUDED.rarity,
        category = EXCLUDED.category,
        card_type = EXCLUDED.card_type,
        card_text = EXCLUDED.card_text,
        card_cost = EXCLUDED.card_cost,
        card_power = EXCLUDED.card_power,
        sub_types = EXCLUDED.sub_types,
        attribute = EXCLUDED.attribute,
        date_scraped = EXCLUDED.date_scraped,
        card_image_id = EXCLUDED.card_image_id,
        card_image_url = EXCLUDED.card_image_url,
        market_price = EXCLUDED.market_price,
        updated_at = CURRENT_TIMESTAMP
      RETURNING *
    `, [
      tcgCard.id,
      card.tcg,
      card.external_id,
      card.name,
      card.set_id,
      card.set_name,
      card.rarity,
      card.category,
      card.card_type,
      card.card_text,
      card.card_cost,
      card.card_power,
      card.sub_types,
      card.attribute,
      card.date_scraped || null,
      card.card_image_id,
      card.card_image_url,
      card.market_price,
    ])

    synced.push(opCardResult.rows[0])
  }

  return synced
}

export default {
  OPTCG_API_BASE,
  OPTCG_ENDPOINTS,
  resolveClientOnePieceInventory,
  fetchAllCardsFromApi,
  fetchStarterCardsFromApi,
  fetchAllSetCardsFromApi,
  fetchPromoCardsFromApi,
  fetchCardsFromApi,
  fetchCardByIdFromApi,
  fetchCardsIndexFromApi,
  fetchSetsFromApi,
  fetchSetCardsFromApi,
  fetchCardPriceHistoryFromApi,
  fetchImageFromApi,
  fetchCatalogCardsFromDb,
  syncAllOpCards,
  listOnePieceInventory,
  upsertOnePieceInventoryItem,
}
