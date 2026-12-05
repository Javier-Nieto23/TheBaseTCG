import { useEffect, useState } from 'react'
import { getApiUrl } from '../utils/host.js'

const API_URL = getApiUrl()
const PAGE_SIZE = 12
const SEARCH_STORAGE_KEY = 'thebasetcg_op_dashboard_search'

const buildFallbackCardArt = (card) => {
    const name = String(card?.name || 'One Piece Card')
    const set = String(card?.set || 'OP-01')
    const svg = `
        <svg xmlns="http://www.w3.org/2000/svg" width="300" height="420" viewBox="0 0 300 420">
            <defs>
                <linearGradient id="bg" x1="0" x2="1" y1="0" y2="1">
                    <stop offset="0%" stop-color="#0f172a"/>
                    <stop offset="100%" stop-color="#111827"/>
                </linearGradient>
            </defs>
            <rect width="300" height="420" rx="18" fill="url(#bg)"/>
            <rect x="12" y="12" width="276" height="396" rx="12" fill="none" stroke="#fbbf24" stroke-width="2" opacity="0.8"/>
            <circle cx="150" cy="130" r="72" fill="#fbbf24" opacity="0.12"/>
            <text x="150" y="155" text-anchor="middle" font-size="24" fill="#f8fafc" font-family="Arial, Helvetica, sans-serif" font-weight="700">${name}</text>
            <text x="150" y="298" text-anchor="middle" font-size="16" fill="#fbbf24" font-family="Arial, Helvetica, sans-serif" font-weight="700">${set}</text>
            <text x="150" y="332" text-anchor="middle" font-size="13" fill="#cbd5e1" font-family="Arial, Helvetica, sans-serif">One Piece TCG</text>
        </svg>
    `

    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

const resolveCardImage = (card) => {
    return card?.image_url || card?.image_small_url || card?.card_image || buildFallbackCardArt(card)
}

const formatPriceValue = (value, currency, exchangeRate) => {
    const numericValue = Number(value ?? 0)
    const displayValue = currency === 'MXN' ? numericValue * Number(exchangeRate || 18.5) : numericValue

    return currency === 'MXN'
        ? `MXN $${displayValue.toFixed(2)}`
        : `USD $${displayValue.toFixed(2)}`
}

const normalizeInventoryName = (value) => String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const normalizeOnePieceCode = (value) => String(value || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')

const extractOnePieceCode = (source) => {
    if (!source) {
        return null
    }

    const candidates = [
        source.card_code,
        source.code,
        source.series,
        source.expansion,
        source.set,
        source.set_name,
        source.set_id,
        source.card_set_id,
        source.card_image_id,
        source.name,
        source.card_name,
    ]

    for (const candidate of candidates) {
        const text = String(candidate || '').trim()
        if (!text) {
            continue
        }

        const match = text.match(/(?:OP|ST|DON|PROMO|SP)?\d{2,4}[- ]?\d{2,4}/i)
        if (match) {
            return match[0].replace(/\s+/g, '').toUpperCase()
        }
    }

    const combined = [source.expansion, source.series].filter(Boolean).map((value) => String(value).trim()).join('')
    const combinedMatch = combined.match(/(?:OP|ST|DON|PROMO|SP)?\d{2,4}\d{2,4}/i)
    if (combinedMatch) {
        return combinedMatch[0].toUpperCase()
    }

    return null
}

const isAlternateArtName = (value) => /alternate art|alt art|alternate|altart/i.test(String(value || ''))

const deriveOnePieceSet = (item) => {
    const code = extractOnePieceCode(item)
    if (code) {
        return code.split('-')[0] || code || 'OP-01'
    }

    const rawExpansion = String(item?.expansion || '').trim()
    const rawSeries = String(item?.series || '').trim()

    if (/^(OP|ST|DON|PROMO|SP)\d{2,4}$/i.test(rawExpansion)) {
        return rawExpansion.toUpperCase()
    }

    if (/^(OP|ST|DON|PROMO|SP)\d{2,4}[- ]?\d{2,4}/i.test(rawSeries)) {
        return rawSeries.match(/^(OP|ST|DON|PROMO|SP)\d{2,4}/i)?.[0]?.toUpperCase() || rawSeries.toUpperCase()
    }

    return rawExpansion || rawSeries || 'OP-01'
}

const scoreOnePieceCatalogMatch = (inventoryItem, candidateCard) => {
    const itemName = String(inventoryItem?.name || inventoryItem?.card_name || '').trim()
    const candidateName = String(candidateCard?.name || '').trim()
    const itemKey = normalizeInventoryName(itemName)
    const candidateKey = normalizeInventoryName(candidateName)
    const itemIsAlt = isAlternateArtName(itemName)
    const candidateIsAlt = isAlternateArtName(candidateName)
    const itemCode = extractOnePieceCode(inventoryItem)
    const candidateCode = extractOnePieceCode(candidateCard)
    const sameBaseName = itemKey === candidateKey || itemKey.includes(candidateKey) || candidateKey.includes(itemKey)
    const sameCode = !!itemCode && !!candidateCode && normalizeOnePieceCode(itemCode) === normalizeOnePieceCode(candidateCode)
    const variantScore = itemIsAlt ? (candidateIsAlt ? 120 : -200) : (!candidateIsAlt ? 120 : -40)

    let score = 0
    if (sameBaseName) score += 80
    if (sameCode) score += 140
    if (itemIsAlt && candidateIsAlt) score += 60
    if (!itemIsAlt && !candidateIsAlt) score += 40
    if (itemCode && candidateCode) score += 20

    return score + variantScore
}

const resolveInventoryCatalogCards = async (inventoryCards = []) => {
    const uniqueInventoryNames = [...new Set(
        inventoryCards
            .map((row) => row?.card_name || row?.name || '')
            .filter(Boolean)
            .map((name) => String(name).trim())
            .filter(Boolean),
    )]

    if (uniqueInventoryNames.length === 0) {
        return []
    }

    const catalogResults = await Promise.all(uniqueInventoryNames.map(async (inventoryName) => {
        try {
            const response = await fetch(`${API_URL}/api/cards/op?q=${encodeURIComponent(inventoryName)}&limit=200`)
            if (!response.ok) {
                return []
            }

            const data = await response.json()
            const candidateCards = Array.isArray(data?.cards) ? data.cards : []
            const inventoryRow = inventoryCards.find((row) => normalizeInventoryName(row?.card_name || row?.name || '') === normalizeInventoryName(inventoryName))

            if (!inventoryRow || candidateCards.length === 0) {
                return []
            }

            return candidateCards.filter((card) => {
                const cardName = String(card?.name || '').trim()
                const inventoryNameNormalized = normalizeInventoryName(inventoryName)
                const cardNameNormalized = normalizeInventoryName(cardName)
                const sameBaseName = inventoryNameNormalized === cardNameNormalized
                    || inventoryNameNormalized.includes(cardNameNormalized)
                    || cardNameNormalized.includes(inventoryNameNormalized)

                const itemCode = extractOnePieceCode(inventoryRow)
                const cardCode = extractOnePieceCode(card)
                const sameCode = !!itemCode && !!cardCode && normalizeOnePieceCode(itemCode) === normalizeOnePieceCode(cardCode)

                const inventoryIsAlt = isAlternateArtName(inventoryName)
                const cardIsAlt = isAlternateArtName(cardName)
                const variantMatches = inventoryIsAlt ? cardIsAlt : !cardIsAlt || sameBaseName || sameCode

                return (sameBaseName || sameCode) && variantMatches
            })
        } catch (error) {
            return []
        }
    }))

    const mergedCards = catalogResults.flat()
    const uniqueCards = Array.from(new Map(mergedCards.map((card) => [String(card?.id || card?.name || '').trim(), card])).values())
    return uniqueCards
}

function OnePieceDashboardPage({ session, cartItems, setCartItems, currency = 'USD', exchangeRate = 18.5 }) {
    const [allCards, setAllCards] = useState([])
    const [filteredCards, setFilteredCards] = useState([])
    const [cards, setCards] = useState([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [selectedCard, setSelectedCard] = useState(null)
    const [searchText, setSearchText] = useState(() => {
        try {
            return localStorage.getItem(SEARCH_STORAGE_KEY) || ''
        } catch (error) {
            return ''
        }
    })
    const [page, setPage] = useState(1)
    const [totalPages, setTotalPages] = useState(1)
    const [pageButtons, setPageButtons] = useState([1, 2, 3, 4])

    const fetchClientInventory = async () => {
        const response = await fetch(`${API_URL}/api/op/cards/all`)
        if (!response.ok) {
            throw new Error('No se pudo consultar el catálogo de One Piece desde la base de datos.')
        }

        const data = await response.json()
        return Array.isArray(data?.cards) ? data.cards : []
    }

    const applySearchToCards = (sourceCards, query = '') => {
        const normalizedQuery = String(query || '').trim().toLowerCase()
        const nextFiltered = !normalizedQuery
            ? sourceCards
            : sourceCards.filter((card) => {
                const haystack = `${card?.name || ''} ${card?.set || ''} ${card?.rarity || ''}`.toLowerCase()
                return haystack.includes(normalizedQuery)
            })

        setFilteredCards(nextFiltered)
        setPage(1)
        setCards(nextFiltered.slice(0, PAGE_SIZE))
        setTotalPages(Math.max(1, Math.ceil(nextFiltered.length / PAGE_SIZE)))
        setPageButtons(Array.from({ length: Math.min(4, Math.max(1, Math.ceil(nextFiltered.length / PAGE_SIZE))) }, (_, index) => index + 1))
        setError(nextFiltered.length === 0 && normalizedQuery ? 'No se encontraron cartas con ese criterio.' : '')

        return nextFiltered
    }

    const loadInventoryCards = async () => {
        try {
            setLoading(true)
            setError('')
            setSelectedCard(null)

            const resolvedCards = await fetchClientInventory()
            setAllCards(resolvedCards)
            const nextFiltered = applySearchToCards(resolvedCards, searchText)

            if (resolvedCards.length === 0) {
                setError('No tienes cartas de One Piece en inventario para mostrar.')
            } else if (nextFiltered.length === 0 && searchText.trim()) {
                setError('No se encontraron cartas con ese criterio.')
            }
        } catch (err) {
            setError(err.message || 'No se pudo conectar con la API de One Piece.')
            setAllCards([])
            setFilteredCards([])
            setCards([])
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadInventoryCards()
    }, [])

    useEffect(() => {
        try {
            localStorage.setItem(SEARCH_STORAGE_KEY, searchText)
        } catch (error) {
            // Ignore storage issues in private browsing or restricted environments.
        }
    }, [searchText])

    const handleSearchSubmit = async (event) => {
        event.preventDefault()
        const query = searchText.trim().toLowerCase()
        const filtered = applySearchToCards(allCards, query)
        setFilteredCards(filtered)
        setError(filtered.length === 0 && query ? 'No se encontraron cartas con ese criterio.' : '')
    }

    const handlePageChange = async (nextPage) => {
        const sourceCards = filteredCards.length > 0 || searchText.trim() ? filteredCards : allCards
        const safePage = Math.min(Math.max(1, nextPage), Math.max(1, Math.ceil(sourceCards.length / PAGE_SIZE)))
        const startIndex = (safePage - 1) * PAGE_SIZE
        const paginatedCards = sourceCards.slice(startIndex, startIndex + PAGE_SIZE)

        setCards(paginatedCards)
        setPage(safePage)

        const buttons = []
        let startButton = Math.max(1, safePage - 1)
        let endButton = Math.min(Math.max(1, Math.ceil(sourceCards.length / PAGE_SIZE)), startButton + 3)

        if (endButton - startButton < 3) {
            startButton = Math.max(1, endButton - 3)
        }

        for (let idx = startButton; idx <= endButton; idx += 1) {
            buttons.push(idx)
        }

        setPageButtons(buttons)
        setError(paginatedCards.length === 0 ? 'No se encontraron cartas en esta página.' : '')
    }

    const addToCart = (card) => {
        const existingItem = cartItems.find((item) => item.id === card.id)

        if (existingItem) {
            setCartItems((items) =>
                items.map((item) =>
                    item.id === card.id ? { ...item, quantity: item.quantity + 1 } : item,
                ),
            )
            return
        }

        const priceUsd = Number(card.price ?? card.prices?.usd ?? 0)

        setCartItems((items) => [
            ...items,
            {
                id: card.id,
                productId: card.id,
                itemType: 'card',
                productType: 'card',
                name: card.name,
                set: card.set || card.set_name || 'OP-01',
                image: resolveCardImage(card),
                rarity: card.rarity,
                priceUsd,
                price: priceUsd,
                quantity: 1,
                tcg: 'One Piece',
            },
        ])
    }

    return (
        <div className="dashboard-shell">
            <header className="dashboard-header">
                <div>
                    <p className="kicker"></p>
                </div>
            </header>
            <form className="search-panel" onSubmit={handleSearchSubmit}>
                <input
                    type="text"
                    value={searchText}
                    onChange={(event) => setSearchText(event.target.value)}
                    placeholder="Buscar carta por nombre o set..."
                    aria-label="Buscar carta por nombre o set"
                />
                <button type="submit" className="search-button">Buscar</button>
            </form>

            {loading && <div className="status-box">Cargando catálogo de One Piece...</div>}
            {error && <div className="status-box error">{error}</div>}

            {!loading && !error && (
                <section className="library-section">
                    <div className="section-title-row">
                        <h3>Biblioteca de cartas</h3>
                        <span>{allCards.length} resultados</span>
                    </div>

                    <div className="cards-grid">
                        {cards.map((card) => {
                            const stockValue = Number(card?.stock ?? card?.quantity ?? card?.inventory_quantity ?? 0)

                            return (
                                <article key={card.id} className="card-item" onClick={() => setSelectedCard(card)}>
                                    <div style={{ position: 'relative' }}>
                                        <img
                                            src={resolveCardImage(card)}
                                            alt={card.name}
                                            loading="lazy"
                                            onError={(event) => {
                                                event.currentTarget.onerror = null
                                                event.currentTarget.src = buildFallbackCardArt(card)
                                            }}
                                        />
                                        <span className="card-stock-tag">Stock: {stockValue}</span>
                                    </div>

                                    <div className="card-info">
                                        <h3>{card.name}</h3>
                                        <p>{card.set || 'OP-01'}</p>
                                        <span>{card.rarity}</span>
                                        <small>{card.price != null ? formatPriceValue(card.price, currency, exchangeRate) : 'Precio no disponible'}</small>
                                    </div>
                                </article>
                            )
                        })}
                    </div>
                </section>
            )}

            {!loading && !error && (
                <div className="pagination-bar" aria-label="Paginación del catálogo de One Piece">
                    <button type="button" className="pagination-button" onClick={() => handlePageChange(page - 1)} disabled={page === 1}>
                        &lt;
                    </button>

                    {pageButtons.map((buttonPage) => (
                        <button
                            key={buttonPage}
                            type="button"
                            className={`pagination-button ${page === buttonPage ? 'active' : ''}`}
                            onClick={() => handlePageChange(buttonPage)}
                        >
                            {buttonPage}
                        </button>
                    ))}

                    <button type="button" className="pagination-button" onClick={() => handlePageChange(page + 1)} disabled={page >= totalPages}>
                        &gt;
                    </button>
                </div>
            )}

            {selectedCard && (
                <div className="modal-backdrop" onClick={() => setSelectedCard(null)}>
                    <div className="modal-card" onClick={(event) => event.stopPropagation()}>
                        <button type="button" className="modal-close" onClick={() => setSelectedCard(null)}>Cerrar</button>

                        <div className="modal-body">
                            <img src={resolveCardImage(selectedCard)} alt={selectedCard.name} onError={(event) => {
                                event.currentTarget.onerror = null
                                event.currentTarget.src = buildFallbackCardArt(selectedCard)
                            }} />

                            <div className="modal-copy">
                                <div className="modal-chip-row">
                                    <span>{selectedCard.rarity}</span>
                                    <span>{selectedCard.set || 'OP-01'}</span>
                                    <span>Stock: {Number(selectedCard.stock ?? selectedCard.quantity ?? selectedCard.inventory_quantity ?? 0)}</span>
                                </div>
                                <h3>{selectedCard.name}</h3>
                                <p className="modal-type">{selectedCard.type_line || 'Carta TCG'}</p>
                                <p className="modal-price">{formatPriceValue(selectedCard.price ?? selectedCard.prices?.usd ?? 0, currency, exchangeRate)}</p>
                                <p className="modal-text">{selectedCard.oracle_text || 'No hay descripción disponible para esta carta.'}</p>

                                <div className="modal-actions">
                                    <button type="button" className="modal-secondary" onClick={() => setSelectedCard(null)}>
                                        Cerrar
                                    </button>
                                    <button type="button" className="modal-primary" onClick={() => {
                                        addToCart(selectedCard)
                                        setSelectedCard(null)
                                    }}>
                                        Agregar al carrito
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}

export default OnePieceDashboardPage
