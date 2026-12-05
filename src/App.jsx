import { useEffect, useState } from 'react'
import './App.css'
import { getApiUrl } from './frontend/utils/host.js'

const API_URL = getApiUrl()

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
      <text x="150" y="332" text-anchor="middle" font-size="13" fill="#cbd5e1" font-family="Arial, Helvetica, sans-serif">The Base</text>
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

function App() {
  const [cards, setCards] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const loadCards = async () => {
      try {
        setLoading(true)
        setError('')

        const response = await fetch(`${API_URL}/api/cards/magic?page=1&limit=60`)

        if (!response.ok) {
          throw new Error('No se pudo conectar con Scryfall')
        }

        const data = await response.json()
        setCards(data.cards || [])

        if (!Array.isArray(data.cards) || data.cards.length === 0) {
          setError('No se encontraron cartas en la respuesta de Scryfall.')
        }
      } catch (err) {
        setError(err.message || 'No se pudo conectar con Scryfall')
      } finally {
        setLoading(false)
      }
    }

    loadCards()
  }, [])

  return (
    <div className="dashboard-shell">
      <header className="dashboard-header">
        <div>
          <p className="kicker">Catálogo digital</p>
          <img src="/logo.svg" alt="The Base TCG" className="brand-logo dashboard-brand" />
        </div>
        <div className="header-badge">Magic · Scryfall</div>
      </header>

      <section className="hero-panel">
        <div className="hero-copy">
          <span className="eyebrow">Dashboard principal</span>
          <h2>Cartas reales de Magic conectadas desde Scryfall</h2>
        </div>
        <div className="hero-stat">
          <strong>{cards.length}</strong>
          <span>cartas cargadas</span>
        </div>
      </section>

      <section className="stats-row">
        <div className="stat-card">
          <span>TCG</span>
          <strong>Magic</strong>
        </div>
        <div className="stat-card">
          <span>Fuente</span>
          <strong>Scryfall</strong>
        </div>
        <div className="stat-card">
          <span>Estado</span>
          <strong>{loading ? 'Cargando' : error ? 'No disponible' : 'Activo'}</strong>
        </div>
      </section>

      {loading && <div className="status-box">Cargando cartas desde Scryfall...</div>}
      {error && <div className="status-box error">{error}</div>}

      {!loading && !error && (
        <section className="library-section">
          <div className="section-title-row">
            <h3>Biblioteca de cartas</h3>
            <span>{cards.length} resultados</span>
          </div>

          <div className="cards-grid">
            {cards.map((card) => {
              const price = card.price ?? card.prices?.usd

              return (
                <article key={card.id} className="card-item">
                  <img
                    src={resolveCardImage(card)}
                    alt={card.name}
                    loading="lazy"
                    onError={(event) => {
                      event.currentTarget.onerror = null
                      event.currentTarget.src = buildFallbackCardArt(card)
                    }}
                  />
                  <div className="card-info">
                    <h3>{card.name}</h3>
                    <p>{card.set || card.set_name}</p>
                    <span>{card.rarity}</span>
                    <small>{price != null ? `$${price}` : 'Precio no disponible'}</small>
                  </div>
                </article>
              )
            })}
          </div>
        </section>
      )}
    </div>
  )
}

export default App
