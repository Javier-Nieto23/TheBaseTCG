import { useEffect, useState } from 'react'
import { getApiUrl } from '../utils/host.js'

const API_URL = getApiUrl()
const SEARCH_STORAGE_KEY = 'thebasetcg_magic_dashboard_search'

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

const resolveCardImage = (card) => {
    const candidate =
        card?.image_uris?.normal ||
        card?.image_uris?.large ||
        card?.image_url ||
        card?.image_small_url ||
        card?.card_faces?.[0]?.image_uris?.normal ||
        card?.art_crop ||
        ''

    return candidate || buildFallbackCardArt(card)
}

const formatPriceValue = (value, currency, exchangeRate) => {
    const numericValue = Number(value ?? 0)
    const displayValue = currency === 'MXN' ? numericValue * Number(exchangeRate || 18.5) : numericValue

    return currency === 'MXN'
        ? `MXN $${displayValue.toFixed(2)}`
        : `USD $${displayValue.toFixed(2)}`
}

const resolveCardDisplayPrice = (card) => {
    if (card?.is_foil === true || String(card?.is_foil || '').toLowerCase() === 'true') {
        return Number(card?.foil_price ?? card?.price ?? card?.prices?.usd_foil ?? card?.prices?.usd ?? 0)
    }

    return Number(card?.price ?? card?.prices?.usd ?? card?.foil_price ?? card?.prices?.usd_foil ?? 0)
}

const getFoilVisualStyle = (isFoil) => {
    if (!isFoil) {
        return {}
    }

    return {
        borderRadius: '14px',
        background: 'linear-gradient(135deg, rgba(255, 244, 140, 0.15), rgba(255, 255, 255, 0.04), rgba(147, 197, 253, 0.12), rgba(251, 191, 36, 0.08))',
        padding: '0',
        position: 'relative',
        overflow: 'hidden',
    }
}

const normalizeMagicName = (value) => String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const foilShimmerStyles = `
    @keyframes foil-shimmer {
        0% { background-position: 120% 0; opacity: 0.2; }
        15% { opacity: 0.7; }
        35% { opacity: 1; }
        50% { background-position: 0% 0; opacity: 0.8; }
        75% { opacity: 1; }
        100% { background-position: -120% 0; opacity: 0.2; }
    }
`

const resolveInventoryCatalogCards = async (inventoryCards = []) => {
    const uniqueNames = [...new Set(
        inventoryCards
            .map((row) => row?.card_name || row?.name || '')
            .filter(Boolean)
            .map((name) => String(name).trim())
            .filter(Boolean),
    )]

    if (uniqueNames.length === 0) {
        return []
    }

    const catalogCards = await Promise.all(uniqueNames.map(async (cardName) => {
        try {
            const response = await fetch(`${API_URL}/api/cards/named?name=${encodeURIComponent(cardName)}`)
            if (!response.ok) {
                return null
            }

            const data = await response.json()
            const card = data?.card
            if (!card || !card.name) {
                return null
            }

            return {
                ...card,
                id: card.id || `${normalizeMagicName(cardName)}-${Math.random().toString(16).slice(2, 8)}`,
                name: card.name,
                set: card.set || card.set_name || 'Magic',
                set_name: card.set_name || card.set || 'Magic',
                price: Number(card.price ?? card.prices?.usd ?? 0),
                prices: {
                    usd: Number(card.prices?.usd ?? card.price ?? 0),
                },
                image_url: resolveCardImage(card),
                image_small_url: card.image_small_url || card.image_url || resolveCardImage(card),
                tcg: 'Magic',
            }
        } catch (error) {
            return null
        }
    }))

    const validCards = catalogCards.filter(Boolean)

    if (validCards.length === uniqueNames.length) {
        return validCards
    }

    return [
        ...validCards,
        ...uniqueNames
            .filter((name) => !validCards.some((card) => normalizeMagicName(card.name) === normalizeMagicName(name)))
            .map((name, index) => ({
                id: `fallback-magic-${index + 1}-${normalizeMagicName(name)}`,
                name,
                set: 'Magic',
                set_name: 'Magic',
                rarity: 'unknown',
                price: 0,
                prices: { usd: 0 },
                image_url: buildFallbackCardArt({ name, set: 'Magic' }),
                image_small_url: buildFallbackCardArt({ name, set: 'Magic' }),
                tcg: 'Magic',
            })),
    ]
}

function DashboardPage({ session, cartItems, setCartItems, currency = 'USD', exchangeRate = 18.5 }) {
    const [cards, setCards] = useState([])
    const [allCards, setAllCards] = useState([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [selectedCard, setSelectedCard] = useState(null)
    const [page, setPage] = useState(1)
    const [searchText, setSearchText] = useState(() => {
        try {
            return localStorage.getItem(SEARCH_STORAGE_KEY) || ''
        } catch (error) {
            return ''
        }
    })
    const [totalPages, setTotalPages] = useState(1)
    const [pageButtons, setPageButtons] = useState([1, 2, 3, 4])

    const applySearch = (resolvedCards, query = '') => {
        const normalizedQuery = String(query || '').trim().toLowerCase()
        const finalCards = normalizedQuery
            ? resolvedCards.filter((card) => `${card?.name || ''} ${card?.set || card?.set_name || ''}`.toLowerCase().includes(normalizedQuery))
            : resolvedCards

        setAllCards(finalCards)
        setPage(1)
        setCards(finalCards.slice(0, 200))

        const total = finalCards.length
        const calculatedPages = Math.max(1, Math.ceil(total / 200))
        setTotalPages(calculatedPages)

        const nextButtons = []
        const maxButtons = Math.min(4, calculatedPages)
        for (let i = 1; i <= maxButtons; i += 1) {
            nextButtons.push(i)
        }
        setPageButtons(nextButtons)

        if (finalCards.length === 0 && normalizedQuery) {
            setError('No se encontraron cartas con ese criterio.')
        } else if (finalCards.length === 0) {
            setError('No se encontraron cartas de Magic en tu inventario.')
        } else {
            setError('')
        }

        return finalCards
    }

    const loadCards = async ({ nextPage = 1, query = '' } = {}) => {
        try {
            setLoading(true)
            setError('')
            setSelectedCard(null)

            const clientResponse = await fetch(`${API_URL}/api/client/magic`)
            if (!clientResponse.ok) {
                throw new Error('No se pudo consultar el inventario de Magic para clientes.')
            }

            const clientData = await clientResponse.json()
            const resolvedCards = Array.isArray(clientData?.cards) ? clientData.cards : []
            const finalCards = applySearch(resolvedCards, query)
            const currentPage = Math.min(Math.max(1, nextPage), Math.max(1, Math.ceil(finalCards.length / 200)))
            setPage(currentPage)
            setCards(finalCards.slice((currentPage - 1) * 200, currentPage * 200))
        } catch (err) {
            setError(err.message || 'No se pudo conectar con la API de Magic.')
            setCards([])
            setAllCards([])
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        try {
            localStorage.setItem(SEARCH_STORAGE_KEY, searchText)
        } catch (error) {
            // Ignore storage issues in restricted environments.
        }
    }, [searchText])

    useEffect(() => {
        loadCards({ nextPage: page, query: searchText })
    }, [])

    const handleSearchSubmit = async (event) => {
        event.preventDefault()
        setPage(1)
        await loadCards({ nextPage: 1, query: searchText })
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

        const priceUsd = resolveCardDisplayPrice(card)

        setCartItems((items) => [
            ...items,
            {
                id: card.id,
                productId: card.id,
                itemType: 'card',
                productType: 'card',
                name: card.name,
                set: card.set || card.set_name,
                image: resolveCardImage(card),
                rarity: card.rarity,
                priceUsd,
                price: priceUsd,
                quantity: 1,
                tcg: 'Magic',
            },
        ])
    }

    const handlePageChange = async (nextPage) => {
        const safePage = Math.min(Math.max(1, nextPage), totalPages)
        setPage(safePage)
        setCards(allCards.slice((safePage - 1) * 200, safePage * 200))
    }

    const isSelectedFoil = selectedCard && (selectedCard?.is_foil === true || String(selectedCard?.is_foil || '').toLowerCase() === 'true')

    return (
        <>
            <style>{foilShimmerStyles}</style>
            <div className="dashboard-shell">
                <header className="dashboard-header">
                    <div>
                        <p className="kicker"></p>
                    </div>

                    <div className="dashboard-header-actions">
                        <form className="search-panel" onSubmit={handleSearchSubmit}>
                            <input
                                type="text"
                                value={searchText}
                                onChange={(event) => setSearchText(event.target.value)}
                                placeholder="Buscar carta por nombre..."
                                aria-label="Buscar carta por nombre"
                            />
                            <button type="submit" className="search-button">Buscar</button>
                        </form>
                    </div>
                </header>

                {loading && <div className="status-box">Cargando catálogo de Magic...</div>}
                {error && <div className="status-box error">{error}</div>}

                {!loading && !error && (
                    <section className="library-section">
                        <div className="section-title-row">
                            <h3>Biblioteca de cartas</h3>
                            <span>{cards.length} resultados</span>
                        </div>

                        <div className="cards-grid">
                            {cards.map((card) => {
                                const price = resolveCardDisplayPrice(card)
                                const stockValue = Number(card?.quantity ?? card?.inventoryQuantity ?? card?.stock ?? 0)
                                const isFoil = card?.is_foil === true || String(card?.is_foil || '').toLowerCase() === 'true'

                                return (
                                    <article key={card.id} className="card-item" onClick={() => setSelectedCard(card)}>
                                        <div style={{ position: 'relative', ...getFoilVisualStyle(isFoil) }}>
                                            <img
                                                src={resolveCardImage(card)}
                                                alt={card.name}
                                                loading="lazy"
                                                style={isFoil ? {
                                                    display: 'block',
                                                    width: '100%',
                                                    borderRadius: '12px',
                                                    filter: 'saturate(1.18) contrast(1.06) brightness(1.02)',
                                                    position: 'relative',
                                                    zIndex: 1,
                                                } : { display: 'block', width: '100%', borderRadius: '12px' }}
                                                onError={(event) => {
                                                    event.currentTarget.onerror = null
                                                    event.currentTarget.src = buildFallbackCardArt(card)
                                                }}
                                            />
                                            {isFoil && (
                                                <div
                                                    aria-hidden="true"
                                                    style={{
                                                        position: 'absolute',
                                                        inset: 0,
                                                        borderRadius: '12px',
                                                        background: 'linear-gradient(115deg, rgba(255,255,255,0) 20%, rgba(255,255,255,0.32) 38%, rgba(255,255,255,0) 52%, rgba(147,197,253,0.26) 64%, rgba(255,255,255,0) 80%)',
                                                        mixBlendMode: 'screen',
                                                        opacity: 0.8,
                                                        pointerEvents: 'none',
                                                        backgroundSize: '220% 100%',
                                                        animation: 'foil-shimmer 5s linear infinite',
                                                        zIndex: 1,
                                                    }}
                                                />
                                            )}
                                            {isFoil && (
                                                <span className="card-foil-tag">Foil</span>
                                            )}
                                            <span className="card-stock-tag">Stock: {stockValue}</span>
                                        </div>

                                        <div className="card-info">
                                            <h3>{card.name}</h3>
                                            <p>{card.set || card.set_name}</p>
                                            <span>{card.rarity}</span>
                                            <small>{price != null ? formatPriceValue(price, currency, exchangeRate) : 'Precio no disponible'}</small>
                                        </div>
                                    </article>
                                )
                            })}
                        </div>
                    </section>
                )}

                {!loading && !error && (
                    <div className="pagination-bar" aria-label="Paginación del catálogo de Magic">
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
                            <div className="modal-header-actions">
                                <div />
                            </div>

                            <div className="modal-body">
                                <div
                                    style={isSelectedFoil ? {
                                        borderRadius: '16px',
                                        position: 'relative',
                                        overflow: 'hidden',
                                        width: '100%',
                                        maxWidth: '360px',
                                        background: 'transparent',
                                        boxShadow: 'inset 0 0 0 1px rgba(148, 163, 184, 0.12)',
                                    } : {}}
                                >
                                    <img
                                        src={resolveCardImage(selectedCard)}
                                        alt={selectedCard.name}
                                        style={isSelectedFoil ? {
                                            display: 'block',
                                            width: '100%',
                                            maxWidth: '100%',
                                            borderRadius: '14px',
                                            filter: 'saturate(1.18) contrast(1.08) brightness(1.04)',
                                            position: 'relative',
                                            zIndex: 1,
                                        } : { display: 'block', maxWidth: '100%', borderRadius: '14px' }}
                                        onError={(event) => {
                                            event.currentTarget.onerror = null
                                            event.currentTarget.src = buildFallbackCardArt(selectedCard)
                                        }}
                                    />
                                    {isSelectedFoil && (
                                        <div
                                            aria-hidden="true"
                                            style={{
                                                position: 'absolute',
                                                inset: 0,
                                                borderRadius: '14px',
                                                background: 'linear-gradient(110deg, rgba(255,255,255,0) 18%, rgba(255,255,255,0.35) 37%, rgba(255,255,255,0) 52%, rgba(147,197,253,0.22) 66%, rgba(255,255,255,0) 80%)',
                                                mixBlendMode: 'screen',
                                                opacity: 0.9,
                                                pointerEvents: 'none',
                                                backgroundSize: '220% 100%',
                                                animation: 'foil-shimmer 5s linear infinite',
                                                zIndex: 2,
                                            }}
                                        />
                                    )}
                                    {isSelectedFoil && (
                                        <span
                                            style={{
                                                position: 'absolute',
                                                top: '10px',
                                                left: '10px',
                                                zIndex: 3,
                                                background: 'linear-gradient(135deg, rgba(250, 204, 21, 0.95), rgba(147, 197, 253, 0.9))',
                                                color: '#0f172a',
                                                borderRadius: '999px',
                                                padding: '4px 8px',
                                                fontSize: '10px',
                                                fontWeight: 800,
                                                boxShadow: '0 2px 10px rgba(251, 191, 36, 0.4)',
                                                letterSpacing: '0.04em',
                                                textTransform: 'uppercase',
                                            }}
                                        >
                                            Foil
                                        </span>
                                    )}
                                </div>

                                <div className="modal-copy">
                                    <div className="modal-chip-row">
                                        <span>{selectedCard.rarity}</span>
                                        <span>{selectedCard.set || selectedCard.set_name}</span>
                                        <span>Stock: {Number(selectedCard.quantity ?? selectedCard.inventoryQuantity ?? selectedCard.stock ?? 0)}</span>
                                    </div>
                                    <h3>{selectedCard.name}</h3>
                                    <p className="modal-type">{selectedCard.type_line || 'Carta TCG'}</p>
                                    <p className="modal-price">{formatPriceValue(resolveCardDisplayPrice(selectedCard), currency, exchangeRate)}</p>
                                    <p className="modal-text">{selectedCard.oracle_text || selectedCard.text || 'No hay descripción disponible para esta carta.'}</p>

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
        </>
    )
}

export default DashboardPage
