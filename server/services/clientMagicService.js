import magicService from './magicService.js'

const normalizeMagicName = (value) => String(value || '')
  .trim()
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()

const buildFallbackCardArt = (card) => {
  const name = String(card?.name || 'Magic Card')
  const set = String(card?.set || card?.set_name || 'Magic')
  const accentList = ['#fbbf24', '#60a5fa', '#a78bfa', '#34d399']
  const accent = accentList[Math.abs(name.length + set.length) % accentList.length]

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="300" height="420" viewBox="0 0 300 420">
      <defs>
        <linearGradient id="bg" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0%" stop-color="#0f172a"/>
          <stop offset="100%" stop-color="#111827"/>
        </linearGradient>
      </defs>
      <rect width="300" height="420" rx="18" fill="url(#bg)"/>
      <rect x="12" y="12" width="276" height="396" rx="12" fill="none" stroke="${accent}" stroke-width="2" opacity="0.8"/>
      <circle cx="150" cy="130" r="72" fill="${accent}" opacity="0.12"/>
      <path d="M72 110 H228 M72 168 H228 M72 226 H228" stroke="${accent}" stroke-opacity="0.32" stroke-width="2"/>
      <text x="150" y="155" text-anchor="middle" font-size="30" fill="#f8fafc" font-family="Arial, Helvetica, sans-serif" font-weight="700">${name}</text>
      <text x="150" y="298" text-anchor="middle" font-size="16" fill="${accent}" font-family="Arial, Helvetica, sans-serif" font-weight="700">${set}</text>
      <text x="150" y="332" text-anchor="middle" font-size="13" fill="#cbd5e1" font-family="Arial, Helvetica, sans-serif">The Base TCG</text>
    </svg>
  `

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

const normalizeCardPayload = (card, inventoryInfo = {}) => {
  const inventoryName = String(inventoryInfo?.card_name || inventoryInfo?.name || card?.name || 'Magic Card').trim()
  const image =
    card?.image_uris?.normal ||
    card?.image_uris?.large ||
    card?.image_url ||
    card?.image_small_url ||
    card?.card_faces?.[0]?.image_uris?.normal ||
    card?.art_crop ||
    buildFallbackCardArt(card || { name: inventoryName, set: inventoryInfo?.expansion || 'Magic' })

  const price = Number(card?.prices?.usd ?? card?.price ?? inventoryInfo?.price ?? 0)

  return {
    id: card?.id || `${normalizeMagicName(inventoryName)}-${Math.random().toString(16).slice(2, 8)}`,
    name: String(card?.name || inventoryName).trim(),
    set: card?.set_name || card?.set || inventoryInfo?.expansion || 'Magic',
    set_name: card?.set_name || card?.set || inventoryInfo?.expansion || 'Magic',
    rarity: card?.rarity || inventoryInfo?.rarity || 'unknown',
    type_line: card?.type_line || 'Magic card',
    oracle_text: card?.oracle_text || 'Carta de Magic.',
    image_url: image,
    image_small_url: card?.image_uris?.small || card?.image_small_url || image,
    card_image: image,
    image: image,
    price: Number.isFinite(price) ? price : 0,
    prices: { usd: Number.isFinite(price) ? price : 0 },
    inventoryQuantity: Number(inventoryInfo?.quantity || 0),
    inventoryName,
    tcg: 'Magic',
  }
}

const resolveClientMagicInventory = async (inventoryRows = []) => {
  const aggregated = new Map()

  for (const row of inventoryRows) {
    const rawName = String(row?.card_name || row?.name || '').trim()
    if (!rawName) continue

    const key = normalizeMagicName(rawName)
    const existing = aggregated.get(key) || { card_name: rawName, quantity: 0 }
    aggregated.set(key, {
      ...existing,
      card_name: rawName,
      quantity: Number(existing.quantity || 0) + Number(row?.quantity || 0),
      expansion: row?.expansion || existing.expansion || 'Magic',
      series: row?.series || existing.series || '',
      rarity: existing.rarity || row?.rarity || 'unknown',
    })
  }

  const resolved = []

  for (const inventoryInfo of aggregated.values()) {
    const name = String(inventoryInfo.card_name || '').trim()
    if (!name) continue

    try {
      const cardData = await magicService.fetchScryfallCardByName(name)
      const normalized = magicService.normalizeScryfallCard(cardData)
      resolved.push(normalizeCardPayload(normalized, inventoryInfo))
    } catch (error) {
      resolved.push(normalizeCardPayload({
        id: `fallback-${normalizeMagicName(name)}`,
        name,
        set_name: inventoryInfo.expansion || 'Magic',
        set: inventoryInfo.expansion || 'Magic',
        rarity: inventoryInfo.rarity || 'unknown',
        prices: { usd: 0 },
      }, inventoryInfo))
    }
  }

  return resolved
}

const normalizeMagicMatchKey = (value = '') => String(value || '')
  .trim()
  .toLowerCase()
  .replace(/\s*\([^)]*\)/g, '')
  .replace(/[^a-z0-9]+/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()

const resolveMagicPrice = (row = {}, fallbackName = '') => {
  const isFoil = row.is_foil === true
    || String(row.is_foil || '').toLowerCase() === 'true'
    || /\*F\*/i.test(String(row.series || ''))
    || /\*F\*/i.test(String(row.card_name || fallbackName || ''))

  const normalizedCardPrices = {
    usd: Number(row?.prices?.usd ?? row?.price ?? 0),
    usd_foil: Number(row?.prices?.usd_foil ?? row?.foil_price ?? row?.market_price ?? 0),
  }

  const fallbackUsd = Number(row.market_price ?? row.foil_price ?? row.price ?? row.prices?.usd ?? row.prices?.usd_foil ?? 0)
  const selectedUsd = isFoil
    ? Number(row.foil_price ?? row.prices?.usd_foil ?? row.market_price ?? normalizedCardPrices.usd_foil ?? fallbackUsd)
    : Number(row.market_price ?? row.prices?.usd ?? row.foil_price ?? normalizedCardPrices.usd ?? fallbackUsd)

  return {
    is_foil: isFoil,
    price: Number.isFinite(selectedUsd) ? selectedUsd : 0,
  }
}

const resolveMagicImage = (row = {}, fallbackSet = 'Magic') => {
  const fallbackName = String(row.name || row.card_name || row.inventory_name || 'Magic Card').trim() || 'Magic Card'
  const image =
    row.image_url ||
    row.image_normal_url ||
    row.image_small_url ||
    row.image_large_url ||
    row.image_uris?.normal ||
    row.image_uris?.large ||
    row.card_image ||
    row.card_image_url ||
    buildFallbackCardArt({ name: fallbackName, set: row.set_name || row.set || row.expansion || fallbackSet })

  return image
}

const mapDbMagicRowToClientCard = (row = {}) => {
  const inventoryQuantity = Number(row.inventory_quantity ?? row.quantity ?? 0)
  const setName = row.set_name || row.set_code || row.inventory_expansion || row.expansion || 'Magic'
  const isFoil = row.is_foil === true
    || String(row.is_foil || '').toLowerCase() === 'true'
    || /\*F\*/i.test(String(row.series || ''))
    || /\*F\*/i.test(String(row.card_name || row.name || ''))
  const priceInfo = resolveMagicPrice(row, row.name || row.inventory_name || row.card_name || '')
  const displayPrice = isFoil ? priceInfo.price : priceInfo.price
  const image = resolveMagicImage(row, setName)
  const inventoryId = Number(row.inventory_id ?? row.id ?? 0) || null
  const magicCardId = row.magic_card_id ?? row.external_id ?? row.magic_id ?? null

  return {
    id: inventoryId || magicCardId || String(row.inventory_id || 'magic-card'),
    inventory_id: inventoryId,
    magic_card_id: magicCardId,
    card_id: magicCardId,
    name: String(row.name || row.inventory_name || row.card_name || 'Magic card').trim(),
    set: setName,
    set_name: setName,
    rarity: row.rarity || 'unknown',
    type_line: row.type_line || 'Magic card',
    oracle_text: row.oracle_text || 'Carta de Magic.',
    image_url: image,
    image_small_url: row.image_small_url || row.image_url || image,
    image: image,
    card_image: image,
    price: Number.isFinite(displayPrice) ? displayPrice : 0,
    prices: { usd: Number.isFinite(displayPrice) ? displayPrice : 0 },
    foil_price: Number(row.foil_price ?? row.prices?.usd_foil ?? 0) || 0,
    tcg: row.tcg || 'Magic',
    quantity: inventoryQuantity,
    inventoryQuantity,
    stock: inventoryQuantity,
    stock_quantity: inventoryQuantity,
    available_quantity: inventoryQuantity,
    is_foil: isFoil,
  }
}

const fetchMagicCardsFromDb = async (pool, query = '') => {
  if (!pool) {
    return []
  }

  const search = String(query || '').trim()
  const normalized = search ? `%${search.toLowerCase()}%` : null

  const inventorySql = `
    SELECT id AS inventory_id, id, quantity, card_name, expansion, series, is_foil, tcg, created_at
    FROM inventory_cards
    WHERE quantity > 0
      AND tcg = 'Magic'
      ${search ? 'AND LOWER(COALESCE(card_name, \'\')) LIKE $1' : ''}
    ORDER BY card_name ASC
  `

  const inventoryResult = await pool.query(inventorySql, normalized ? [normalized] : [])
  const cards = []

  for (const inventoryRow of inventoryResult.rows) {
    const inventoryName = String(inventoryRow.card_name || '').trim()
    if (!inventoryName) continue

    const normalizedInventorySeries = String(inventoryRow.series || '')
      .replace(/\*F\*/gi, '')
      .trim()
      .replace(/s$/i, '')
    const normalizedInventoryName = String(inventoryName)
      .replace(/\s*\([^)]*\)/g, '')
      .replace(/[^a-z0-9]+/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase()

    let magicRow = null

    const matchSql = `
      SELECT *
      FROM magic_cards
      WHERE (
        LOWER(regexp_replace(COALESCE(card_name, name, ''), '[^a-zA-Z0-9]+', ' ', 'g')) = $1
        OR LOWER(regexp_replace(COALESCE(card_name, name, ''), '[^a-zA-Z0-9]+', ' ', 'g')) LIKE $2
      )
        AND (
          LOWER(COALESCE(set_code, '')) = LOWER(COALESCE($3, ''))
          OR LOWER(COALESCE(expansion, '')) = LOWER(COALESCE($3, ''))
          OR LOWER(COALESCE(set_name, '')) = LOWER(COALESCE($3, ''))
          OR (
            LOWER(regexp_replace(regexp_replace(COALESCE(series, collector_number, ''), '[^a-zA-Z0-9]+', '', 'g'), 's$', '', 'g')) = LOWER(regexp_replace(regexp_replace(COALESCE($4, ''), '[^a-zA-Z0-9]+', '', 'g'), 's$', '', 'g'))
            AND LOWER(regexp_replace(regexp_replace(COALESCE(series, collector_number, ''), '[^a-zA-Z0-9]+', '', 'g'), 's$', '', 'g')) <> ''
            AND LOWER(regexp_replace(regexp_replace(COALESCE($4, ''), '[^a-zA-Z0-9]+', '', 'g'), 's$', '', 'g')) <> ''
          )
        )
      ORDER BY
        CASE WHEN LOWER(regexp_replace(COALESCE(card_name, name, ''), '[^a-zA-Z0-9]+', ' ', 'g')) = $1 THEN 0 ELSE 1 END,
        CASE WHEN LOWER(COALESCE(set_code, '')) = LOWER(COALESCE($3, '')) THEN 0 ELSE 1 END,
        CASE WHEN LOWER(COALESCE(expansion, '')) = LOWER(COALESCE($3, '')) THEN 0 ELSE 1 END,
        CASE WHEN LOWER(COALESCE(set_name, '')) = LOWER(COALESCE($3, '')) THEN 0 ELSE 1 END,
        released_at DESC NULLS LAST
      LIMIT 1
    `

    const matchResult = await pool.query(matchSql, [
      normalizedInventoryName,
      `%${normalizedInventoryName}%`,
      inventoryRow.expansion || '',
      normalizedInventorySeries || '',
    ])

    magicRow = matchResult.rows[0]

    if (!magicRow) {
      try {
        const fallbackCard = await magicService.fetchScryfallCardByName(inventoryName)
        const normalizedCard = magicService.normalizeScryfallCard(fallbackCard)
        magicRow = normalizedCard
      } catch (error) {
        magicRow = null
      }
    }

    const mergedRow = {
      ...magicRow,
      ...inventoryRow,
      magic_card_id: magicRow?.id || magicRow?.external_id || null,
      inventory_id: inventoryRow.inventory_id ?? inventoryRow.id,
      id: inventoryRow.inventory_id ?? inventoryRow.id,
      name: magicRow?.name || inventoryName,
      card_name: magicRow?.card_name || magicRow?.name || inventoryName,
      inventory_name: inventoryName,
      inventory_quantity: inventoryRow.quantity,
      quantity: inventoryRow.quantity,
      tcg: 'Magic',
      is_foil: inventoryRow.is_foil === true || String(inventoryRow.is_foil || '').toLowerCase() === 'true' || /\*F\*/i.test(String(inventoryRow.series || '')),
    }

    cards.push(mapDbMagicRowToClientCard(mergedRow))
  }

  return cards
}

export default {
  resolveClientMagicInventory,
  fetchMagicCardsFromDb,
  normalizeMagicName,
}
