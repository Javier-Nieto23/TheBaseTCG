const OPTCG_API_BASE = (process.env.OPTCG_API_BASE || 'https://optcg-api.arjunbansal-ai.workers.dev').replace(/\/$/, '')
const OPTCG_API_KEY = String(process.env.OPTCG_API_KEY || process.env.VITE_OPTCG_API_KEY || '').trim()

const OPTCG_HEADERS = {
    'User-Agent': 'TheBaseTCG/1.0',
    Accept: 'application/json',
}

if (OPTCG_API_KEY) {
    OPTCG_HEADERS['X-API-Key'] = OPTCG_API_KEY
}

const stripVariantSuffix = (value) => String(value || '')
    .replace(/\s*\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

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

const normalizeOnePieceCard = (rawCard = {}) => {
    const name = String(rawCard?.name || rawCard?.card_name || rawCard?.cardName || rawCard?.title || 'One Piece Card').trim()
    const set = String(rawCard?.set || rawCard?.set_name || rawCard?.expansion || rawCard?.series || 'One Piece').trim()
    const series = String(rawCard?.series || rawCard?.series_name || rawCard?.set || '').trim()
    const rarity = String(rawCard?.rarity || rawCard?.card_rarity || rawCard?.rarity_name || 'Unknown').trim()
    const cardCode = String(rawCard?.card_code || rawCard?.code || rawCard?.cardCode || rawCard?.serial || '').trim()
    const image = String(rawCard?.image_url || rawCard?.image || rawCard?.imageUrl || rawCard?.img || rawCard?.card_image || rawCard?.card_image_url || '').trim()

    return {
        id: rawCard?.id || rawCard?.card_id || rawCard?.card_set_id || rawCard?.card_image_id || `${name}-${set}-${cardCode || 'no-code'}`,
        name,
        tcg: 'One Piece',
        set,
        set_name: set,
        series,
        rarity,
        card_code: cardCode,
        code: cardCode,
        image,
        image_url: image,
        image_small_url: image,
        card_image: image,
        prices: { usd: Number(rawCard?.market_price ?? rawCard?.price ?? rawCard?.inventory_price ?? 0) || 0 },
        price: Number(rawCard?.market_price ?? rawCard?.price ?? rawCard?.inventory_price ?? 0) || 0,
    }
}

const buildLookupUrls = (query = '') => {
    const q = String(query || '').trim()
    const baseUrls = [
        `${OPTCG_API_BASE}/cards`,
        `${OPTCG_API_BASE}/cards/search`,
        `${OPTCG_API_BASE}/cards/index`,
        `${OPTCG_API_BASE}/api/cards`,
        `${OPTCG_API_BASE}/api/cards/search`,
        `${OPTCG_API_BASE}/api/cards/index`,
    ]

    if (!q) {
        return [...new Set(baseUrls)]
    }

    const variants = [
        q,
        q.replace(/\s+/g, ' '),
        stripVariantSuffix(q),
    ]

    const uniqueUrls = new Set(baseUrls)
    for (const value of variants) {
        for (const base of baseUrls) {
            uniqueUrls.add(`${base}?q=${encodeURIComponent(value)}`)
            uniqueUrls.add(`${base}?search=${encodeURIComponent(value)}`)
            uniqueUrls.add(`${base}?name=${encodeURIComponent(value)}`)
            uniqueUrls.add(`${base}?query=${encodeURIComponent(value)}`)
        }
    }

    return [...uniqueUrls]
}

const requestOnePieceCards = async (endpoint) => {
    try {
        const response = await fetch(endpoint, { headers: OPTCG_HEADERS })
        if (response.status === 401 || response.status === 403) {
            console.warn(`[OPTCG][AUTH] blocked request to ${endpoint}. Add OPTCG_API_KEY to enable the catalog endpoint.`)
            return []
        }
        if (!response.ok) {
            return []
        }

        const payload = await response.json()
        return extractCardsFromPayload(payload).map(normalizeOnePieceCard)
    } catch (error) {
        return []
    }
}

async function fetchOnePieceCards({ page = 1, limit = 20, query = '', queries = [] } = {}) {
    const rawQueries = Array.isArray(queries) ? queries : []
    const candidateQueries = [...new Set([
        query,
        ...rawQueries,
        ...rawQueries.map((value) => stripVariantSuffix(value)),
    ].filter((value) => String(value || '').trim()).map((value) => String(value).trim()))]

    const collectedCards = []
    const seen = new Set()

    for (const searchTerm of candidateQueries.length > 0 ? candidateQueries : ['']) {
        const urls = buildLookupUrls(searchTerm)
        for (const endpoint of urls) {
            const cards = await requestOnePieceCards(endpoint)
            for (const card of cards) {
                const uniqueKey = `${card.name}-${card.set}-${card.card_code || card.code || ''}`
                if (!card.name || seen.has(uniqueKey)) continue
                seen.add(uniqueKey)
                collectedCards.push(card)
            }
        }
    }

    const normalizedQuery = String(candidateQueries[0] || query || '').trim().toLowerCase()
    const filteredCards = normalizedQuery
        ? collectedCards.filter((card) => {
            const haystack = `${card.name || ''} ${card.set || ''} ${card.rarity || ''} ${card.series || ''}`.toLowerCase()
            const nameWithoutVariant = stripVariantSuffix(card.name || '')
            return haystack.includes(normalizedQuery)
                || nameWithoutVariant.includes(normalizedQuery)
                || normalizedQuery.includes(nameWithoutVariant)
        })
        : collectedCards

    const safePage = Math.max(1, Number(page || 1))
    const safeLimit = Math.max(1, Number(limit || 20))
    const totalCards = filteredCards.length
    const totalPages = Math.max(1, Math.ceil(totalCards / safeLimit))
    const start = (safePage - 1) * safeLimit

    return {
        cards: filteredCards.slice(start, start + safeLimit),
        total_cards: totalCards,
        total_pages: totalPages,
        page: Math.min(safePage, totalPages),
        source: 'op_new_api',
        message: totalCards === 0 ? 'No se encontraron cartas en la nueva API de One Piece.' : undefined,
    }
}

export default {
    fetchOnePieceCards,
    normalizeOnePieceCard,
}
