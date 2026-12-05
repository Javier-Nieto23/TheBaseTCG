import magicService from './magicService.js'

export class AbstractCardScanResolver {
    constructor(pool = null) {
        if (new.target === AbstractCardScanResolver) {
            throw new TypeError('AbstractCardScanResolver cannot be instantiated directly.')
        }

        this.pool = pool
    }

    normalizeQuery(rawValue = '') {
        const text = String(rawValue || '')
            .replace(/\r/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()

        if (!text) {
            return []
        }

        const alphabeticTokens = text
            .split(/\s+/)
            .map((token) => token.replace(/[^a-zA-Z]/g, ''))
            .filter((token) => token.length >= 2)

        const variants = new Set()
        variants.add(text)
        variants.add(text.replace(/[^a-zA-Z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim())
        variants.add(alphabeticTokens.join(' '))
        variants.add(alphabeticTokens.join(''))
        variants.add(text.toLowerCase())

        if (text.length > 3) {
            variants.add(text.replace(/\s+/g, ''))
        }

        return [...variants]
            .map((value) => String(value || '').trim())
            .filter((value) => value.length >= 2)
            .slice(0, 8)
    }

    async resolve(rawText) {
        const variants = this.normalizeQuery(rawText)
        if (!variants.length) {
            return []
        }

        const allCards = []
        const seenNames = new Set()

        const dbCards = await this.searchInDatabase(variants, seenNames)
        allCards.push(...dbCards)

        if (allCards.length < 8) {
            const remoteCards = await this.searchInRemoteSource(variants, seenNames)
            allCards.push(...remoteCards)
        }

        return allCards.slice(0, 12)
    }

    async searchInDatabase() {
        throw new Error('searchInDatabase debe ser implementado por la subclase.')
    }

    async searchInRemoteSource() {
        throw new Error('searchInRemoteSource debe ser implementado por la subclase.')
    }
}

export class MagicCardScanResolver extends AbstractCardScanResolver {
    constructor(pool = null, cardService = magicService) {
        super(pool)
        this.cardService = cardService
    }

    async searchInDatabase(variants, seenNames) {
        if (!this.pool) {
            return []
        }

        const cards = []

        try {
            const clauses = variants.slice(0, 6).map((variant, index) => `(
        LOWER(name) ILIKE $${index + 1}
        OR LOWER(card_name) ILIKE $${index + 1}
        OR LOWER(set_name) ILIKE $${index + 1}
      )`)

            const sql = `
        SELECT * FROM magic_cards
        WHERE ${clauses.join(' OR ')}
        ORDER BY name ASC
        LIMIT 12;
      `

            const queryValues = variants.slice(0, 6).map((value) => `%${value.toLowerCase()}%`)
            const dbResult = await this.pool.query(sql, queryValues)

            for (const row of dbResult.rows) {
                const cardName = String(row?.name || row?.card_name || '').trim()
                if (!cardName || seenNames.has(cardName.toLowerCase())) {
                    continue
                }

                seenNames.add(cardName.toLowerCase())
                cards.push({
                    id: row.id,
                    name: cardName,
                    set_name: row.set_name || row.expansion || 'Magic',
                    set: row.set_code || row.expansion || row.set_name || 'Magic',
                    rarity: row.rarity || 'unknown',
                    image_url: row.image_small_url || row.image_url || row.image_normal_url || row.image_large_url || '',
                    image_small_url: row.image_small_url || row.image_url || row.image_normal_url || row.image_large_url || '',
                    market_price: row.market_price ?? row.price ?? null,
                    foil_price: row.foil_price ?? null,
                    source: 'database',
                    collector_number: row.collector_number || row.series || '',
                    tcg: row.tcg || 'Magic',
                })
            }
        } catch (error) {
            console.warn('[MAGIC-SCANNER] DB scan failed', error.message)
        }

        return cards
    }

    async searchInRemoteSource(variants, seenNames) {
        const cards = []

        for (const variant of variants.slice(0, 5)) {
            try {
                const searchResponse = await this.cardService.fetchScryfallCardByName(variant)
                const card = searchResponse && searchResponse.name ? searchResponse : null
                if (!card) continue

                const normalized = this.cardService.normalizeScryfallCard(card)
                const candidateName = String(normalized.name || '').trim()
                if (!candidateName || seenNames.has(candidateName.toLowerCase())) {
                    continue
                }

                seenNames.add(candidateName.toLowerCase())
                cards.push({
                    id: normalized.id || `scryfall-${candidateName}`,
                    name: candidateName,
                    set_name: normalized.set_name || 'Magic',
                    set: normalized.set || normalized.set_name || 'Magic',
                    rarity: normalized.rarity || 'unknown',
                    image_url: normalized.image_url || normalized.image_small_url || '',
                    image_small_url: normalized.image_small_url || normalized.image_url || '',
                    market_price: normalized.price ?? null,
                    foil_price: normalized.prices?.usd_foil ?? null,
                    source: 'scryfall',
                    collector_number: normalized.collector_number || '',
                    tcg: 'Magic',
                })
            } catch (error) {
                continue
            }
        }

        return cards
    }
}

export default new MagicCardScanResolver()
