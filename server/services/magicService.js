const SCRYFALL_BASE_URL = 'https://api.scryfall.com'
const SCRYFALL_HEADERS = {
    'User-Agent': 'TheBaseTCG/1.0',
    Accept: 'application/json',
}

function buildCardArtDataUri(name, set = 'Magic', accent = '#fbbf24') {
    const safeName = String(name || 'Magic Card')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
    const safeSet = String(set || 'Magic')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')

    const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="300" height="420" viewBox="0 0 300 420">
      <defs>
        <linearGradient id="g" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0%" stop-color="#0f172a"/>
          <stop offset="100%" stop-color="#111827"/>
        </linearGradient>
      </defs>
      <rect width="300" height="420" rx="16" fill="url(#g)"/>
      <rect x="12" y="12" width="276" height="396" rx="12" fill="none" stroke="${accent}" stroke-opacity="0.75"/>
      <circle cx="150" cy="150" r="82" fill="${accent}" fill-opacity="0.12"/>
      <path d="M76 118h148M76 174h148M76 230h148" stroke="${accent}" stroke-opacity="0.28" stroke-width="2"/>
      <text x="150" y="157" text-anchor="middle" font-size="30" fill="#f8fafc" font-family="Arial, Helvetica, sans-serif" font-weight="700">${safeName}</text>
      <text x="150" y="314" text-anchor="middle" font-size="18" fill="${accent}" font-family="Arial, Helvetica, sans-serif" font-weight="700">${safeSet}</text>
      <text x="150" y="345" text-anchor="middle" font-size="14" fill="#cbd5e1" font-family="Arial, Helvetica, sans-serif">The Base TCG</text>
    </svg>
  `

    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms))
}

async function fetchScryfallJson(url, { headers = {}, retryCount = 4 } = {}) {
    let attempts = 0

    while (attempts <= retryCount) {
        const response = await fetch(url, { headers })

        if (response.status === 429) {
            const retryAfterHeader = response.headers.get('retry-after')
            const retryMs = Number(retryAfterHeader || 60) * 1000
            const waitMs = Math.max(retryMs, 5000 + attempts * 1000)
            console.warn(`[Scryfall] rate limited, waiting ${Math.round(waitMs / 1000)}s before retry ${attempts + 1}/${retryCount + 1}`)
            await wait(waitMs)
            attempts += 1
            continue
        }

        if (!response.ok) {
            const body = await response.text()
            throw new Error(`Scryfall request failed: ${response.status} - ${body}`)
        }

        return response.json()
    }

    throw new Error('Scryfall request retries exhausted after rate limiting.')
}

function normalizeDbText(value, maxLength = 255) {
    if (value === null || value === undefined || value === '') {
        return null
    }

    const text = String(value).trim()
    if (!text) {
        return null
    }

    return text.length > maxLength ? text.slice(0, maxLength) : text
}

function normalizeScryfallCard(card) {
    const imageNormal =
        card.image_uris?.normal ||
        card.image_uris?.large ||
        card.card_faces?.[0]?.image_uris?.normal ||
        card.card_faces?.[1]?.image_uris?.normal ||
        buildCardArtDataUri(card.name, card.set_name || card.set || 'Magic')

    const oracleText =
        card.oracle_text ||
        card.card_faces?.map((face) => face.oracle_text).filter(Boolean).join(' // ') ||
        null

    return {
        id: card.id,
        scryfall_id: card.id,
        name: card.name,
        set_code: card.set || card.set_code || null,
        set_name: card.set_name || card.set || 'Unknown set',
        set: card.set || card.set_code || card.set_name || 'Unknown set',
        rarity: card.rarity || 'unknown',
        lang: card.lang || 'en',
        image_url: imageNormal,
        image_small_url: card.image_uris?.small || card.card_faces?.[0]?.image_uris?.small || imageNormal,
        image_uris: {
            small: card.image_uris?.small || card.card_faces?.[0]?.image_uris?.small || imageNormal,
            normal: imageNormal,
            large: card.image_uris?.large || card.card_faces?.[0]?.image_uris?.large || imageNormal,
        },
        mana_cost: card.mana_cost || null,
        type_line: card.type_line || null,
        oracle_text: oracleText,
        flavor_text: card.flavor_text || null,
        collector_number: card.collector_number || null,
        color_identity: card.color_identity || [],
        colors: card.colors || [],
        price: card.prices?.usd ?? null,
        prices: {
            usd: card.prices?.usd ?? null,
            usd_foil: card.prices?.usd_foil ?? null,
            eur: card.prices?.eur ?? null,
            tix: card.prices?.tix ?? null,
        },
        uri: card.scryfall_uri || null,
        tcg: 'Magic',
    }
}

function normalizeMagicCardForDb(card = {}) {
    const normalized = normalizeScryfallCard(card)
    const colors = Array.isArray(card.colors) ? card.colors : normalized.colors || []
    const colorIdentity = Array.isArray(card.color_identity) ? card.color_identity : normalized.color_identity || []
    const keywords = Array.isArray(card.keywords) ? card.keywords : []

    const imageUrl =
        card.image_uris?.normal ||
        card.image_uris?.large ||
        card.card_faces?.[0]?.image_uris?.normal ||
        card.card_faces?.[1]?.image_uris?.normal ||
        normalized.image_url ||
        null

    const imageSmall =
        card.image_uris?.small ||
        card.card_faces?.[0]?.image_uris?.small ||
        normalized.image_small_url ||
        imageUrl ||
        null

    const setCode = normalizeDbText(card.set_code || card.set || card.set_name || '', 20)
    const collectorNumber = normalizeDbText(card.collector_number || '', 50)

    return {
        tcg: normalizeDbText('Magic', 30),
        external_id: normalizeDbText(card.id || card.scryfall_id || `magic-${Date.now()}`, 100),
        name: normalizeDbText(card.name || 'Magic card', 255),
        card_name: normalizeDbText(card.name || 'Magic card', 255),
        set_code: setCode,
        expansion: setCode,
        set_name: normalizeDbText(card.set_name || card.set || '', 255),
        collector_number: collectorNumber,
        series: collectorNumber,
        rarity: normalizeDbText(card.rarity || normalized.rarity || 'unknown', 50),
        mana_cost: normalizeDbText(card.mana_cost || '', 255),
        type_line: normalizeDbText(card.type_line || '', 255),
        oracle_text: normalizeDbText(card.oracle_text || normalized.oracle_text || '', 255),
        power: normalizeDbText(card.power || '', 20),
        toughness: normalizeDbText(card.toughness || '', 20),
        colors: JSON.stringify(colors),
        color_identity: JSON.stringify(colorIdentity),
        keywords: JSON.stringify(keywords),
        image_url: imageUrl || null,
        image_small_url: imageSmall || imageUrl || null,
        image_normal_url: imageUrl || null,
        image_large_url: normalizeDbText(String(card.image_uris?.large || card.card_faces?.[0]?.image_uris?.large || card.image_uris?.normal || imageUrl || '').trim(), 255) || null,
        scryfall_uri: normalizeDbText(String(card.scryfall_uri || normalized.uri || '').trim(), 255) || null,
        released_at: card.released_at ? new Date(card.released_at) : null,
        market_price: Number(card.prices?.usd ?? normalized.price ?? 0) || null,
        foil_price: Number(card.prices?.usd_foil ?? 0) || null,
    }
}

async function upsertMagicCard(pool, card) {
    if (!pool) {
        throw new Error('Pool de PostgreSQL no disponible para sincronizar cartas de Magic.')
    }

    const row = normalizeMagicCardForDb(card)
    const result = await pool.query(`
        INSERT INTO magic_cards (
            tcg,
            external_id,
            name,
            card_name,
            set_code,
            expansion,
            set_name,
            collector_number,
            series,
            rarity,
            mana_cost,
            type_line,
            oracle_text,
            power,
            toughness,
            colors,
            color_identity,
            keywords,
            image_url,
            image_small_url,
            image_normal_url,
            image_large_url,
            scryfall_uri,
            released_at,
            market_price,
            foil_price,
            updated_at
        ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11,
            $12, $13, $14, $15, $16, $17, $18, $19, $20,
            $21, $22, $23, $24, $25, $26, CURRENT_TIMESTAMP
        )
        ON CONFLICT (tcg, external_id)
        DO UPDATE SET
            name = EXCLUDED.name,
            card_name = EXCLUDED.card_name,
            set_code = EXCLUDED.set_code,
            expansion = EXCLUDED.expansion,
            set_name = EXCLUDED.set_name,
            collector_number = EXCLUDED.collector_number,
            series = EXCLUDED.series,
            rarity = EXCLUDED.rarity,
            mana_cost = EXCLUDED.mana_cost,
            type_line = EXCLUDED.type_line,
            oracle_text = EXCLUDED.oracle_text,
            power = EXCLUDED.power,
            toughness = EXCLUDED.toughness,
            colors = EXCLUDED.colors,
            color_identity = EXCLUDED.color_identity,
            keywords = EXCLUDED.keywords,
            image_url = EXCLUDED.image_url,
            image_small_url = EXCLUDED.image_small_url,
            image_normal_url = EXCLUDED.image_normal_url,
            image_large_url = EXCLUDED.image_large_url,
            scryfall_uri = EXCLUDED.scryfall_uri,
            released_at = EXCLUDED.released_at,
            market_price = EXCLUDED.market_price,
            foil_price = EXCLUDED.foil_price,
            updated_at = CURRENT_TIMESTAMP
        RETURNING *
    `, [
        row.tcg,
        row.external_id,
        row.name,
        row.card_name,
        row.set_code,
        row.expansion,
        row.set_name,
        row.collector_number,
        row.series,
        row.rarity,
        row.mana_cost,
        row.type_line,
        row.oracle_text,
        row.power,
        row.toughness,
        row.colors,
        row.color_identity,
        row.keywords,
        row.image_url,
        row.image_small_url,
        row.image_normal_url,
        row.image_large_url,
        row.scryfall_uri,
        row.released_at,
        row.market_price,
        row.foil_price,
    ])

    return result.rows[0]
}

async function syncMagicCardsFromScryfall({ pool, query = 'game:paper lang:en', page = 1, limit = 20 } = {}) {
    if (!pool) {
        throw new Error('Pool de PostgreSQL no disponible para sincronizar Magic.')
    }

    const result = await fetchScryfallCardsSearch({ query, page, limit })
    const synced = []

    for (const card of result.cards || []) {
        const saved = await upsertMagicCard(pool, card)
        synced.push(saved)
    }

    return {
        cards: synced,
        total: synced.length,
        source: 'scryfall',
        page,
        q: query,
    }
}

async function fetchScryfallCardByName(name) {
    const url = new URL(`${SCRYFALL_BASE_URL}/cards/named`)
    url.searchParams.set('fuzzy', name)

    return fetchScryfallJson(url, { headers: SCRYFALL_HEADERS })
}

async function fetchScryfallCardById(id) {
    return fetchScryfallJson(`${SCRYFALL_BASE_URL}/cards/${id}`, { headers: SCRYFALL_HEADERS })
}

async function fetchScryfallCardsSearch({ query = 'game:paper lang:en', page = 1, limit = 20 } = {}) {
    const searchUrl = new URL(`${SCRYFALL_BASE_URL}/cards/search`)
    searchUrl.searchParams.set('q', query)
    searchUrl.searchParams.set('page', String(page))
    searchUrl.searchParams.set('order', 'name')

    const data = await fetchScryfallJson(searchUrl, { headers: SCRYFALL_HEADERS })
    const cards = (data.data || [])
        .filter((card) => card && card.name)
        .slice(0, limit)
        .map(normalizeScryfallCard)

    return {
        cards,
        total_cards: data.total_cards || cards.length,
        has_more: Boolean(data.has_more),
        next_page: data.next_page || null,
        page,
        q: query,
    }
}

async function buildFallbackMagicCards(limit = 60) {
    const staples = [
        'Black Lotus', 'Mox Sapphire', 'Mox Pearl', 'Mox Jet', 'Mox Emerald', 'Mox Ruby',
        'Ancestral Recall', 'Time Walk', 'Timetwister', 'Wheel of Fortune', 'Brainstorm',
        'Ponder', 'Force of Will', 'Snapcaster Mage', 'Lightning Bolt', 'Counterspell',
        'Swords to Plowshares', 'Wrath of God', 'Path to Exile', 'Sol Ring', 'Dark Ritual',
        'Demonic Tutor', 'Fury', 'Tundra', 'Volcanic Island', 'Taiga', 'Badlands', 'Underground Sea',
        'Flooded Strand', 'Polluted Delta', 'Windswept Heath', 'Bloodstained Mire',
        'Murderous Rider', 'Fable of the Mirror-Breaker', 'Expressive Iteration', 'Ledger Shredder',
        'Aether Vial', 'The One Ring', 'Misty Rainforest', 'Scalding Tarn', 'Hallowed Moonlight'
    ]

    const safeLimit = Math.max(Number(limit) || 0, 12)
    const selected = staples.slice(0, Math.min(safeLimit, staples.length))

    const cards = await Promise.all(selected.map(async (name, index) => {
        let scryfallCard = null

        try {
            scryfallCard = await fetchScryfallCardByName(name)
        } catch (error) {
            scryfallCard = null
        }

        const image =
            scryfallCard?.image_uris?.normal ||
            scryfallCard?.card_faces?.[0]?.image_uris?.normal ||
            buildCardArtDataUri(name, scryfallCard?.set_name || 'Magic')

        return {
            id: `fallback-magic-${index + 1}`,
            name,
            set: scryfallCard?.set_name || 'Magic',
            rarity: scryfallCard?.rarity || 'rare',
            lang: 'en',
            image_url: image,
            image_small_url: scryfallCard?.image_uris?.small || image,
            image_uris: {
                normal: image,
                small: scryfallCard?.image_uris?.small || image,
            },
            price: scryfallCard?.prices?.usd ?? 12 + (index % 8),
            prices: { usd: scryfallCard?.prices?.usd ?? 12 + (index % 8) },
            type_line: scryfallCard?.type_line || 'Magic card',
            oracle_text: scryfallCard?.oracle_text || 'Carta de respaldo para pruebas locales.',
            tcg: 'Magic',
        }
    }))

    return cards
}

async function fetchMagicCards({ page = 1, limit = 20, query = 'game:paper lang:en' } = {}) {
    try {
        const result = await fetchScryfallCardsSearch({ query, page, limit })
        return {
            ...result,
            source: 'scryfall',
        }
    } catch (error) {
        const fallbackCards = await buildFallbackMagicCards(limit)
        return {
            cards: fallbackCards,
            total_cards: fallbackCards.length,
            has_more: false,
            next_page: null,
            page,
            q: query,
            source: 'fallback',
            message: 'Scryfall no respondió; se usaron cartas de respaldo.',
        }
    }
}

export default {
    fetchMagicCards,
    fetchScryfallCardByName,
    fetchScryfallCardById,
    fetchScryfallCardsSearch,
    normalizeScryfallCard,
    normalizeMagicCardForDb,
    upsertMagicCard,
    syncMagicCardsFromScryfall,
    buildFallbackMagicCards,
}
