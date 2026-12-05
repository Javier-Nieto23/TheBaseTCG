import { useEffect, useState } from 'react'
import { getApiUrl } from '../utils/host.js'

const API_URL = getApiUrl()
const defaultImage = 'https://placehold.co/500x700/f2efe9/49515c?text=TCG'

const formatQuantity = (value) => {
    const numeric = Number(value ?? 0)
    return Number.isFinite(numeric) ? numeric : 0
}

export default function MagicCardsDashboard({ onAddToSale }) {
    const [inventoryCards, setInventoryCards] = useState([])
    const [loading, setLoading] = useState(true)

    useEffect(() => {
        let isMounted = true

        const loadInventory = async () => {
            try {
                const response = await fetch(`${API_URL}/api/admin/inventory`)
                if (!response.ok) {
                    throw new Error('No se pudo cargar el inventario')
                }

                const data = await response.json()
                const cards = Array.isArray(data?.cards) ? data.cards : []

                if (!isMounted) {
                    return
                }

                setInventoryCards(
                    cards.map((card, index) => ({
                        id: card.id ?? `${card.card_name ?? 'inventory'}-${index}`,
                        name: card.card_name || card.name || 'Carta sin nombre',
                        setName: card.set_name || card.expansion || card.series || 'Sin set',
                        tcg: card.tcg || 'Magic',
                        quantity: formatQuantity(card.quantity),
                        image: card.image_url || card.image || card.image_normal_url || defaultImage,
                        isFoil: Boolean(card.is_foil),
                    })),
                )
            } catch (error) {
                if (isMounted) {
                    setInventoryCards([])
                }
            } finally {
                if (isMounted) {
                    setLoading(false)
                }
            }
        }

        loadInventory()
        return () => {
            isMounted = false
        }
    }, [])

    return (
        <div className="pos-product-grid">
            {loading ? (
                <div className="pos-empty-state">Cargando inventario...</div>
            ) : inventoryCards.length === 0 ? (
                <div className="pos-empty-state">No hay cartas en inventario.</div>
            ) : (
                inventoryCards.map((card) => (
                    <article key={card.id} className="pos-product-card">
                        <button
                            type="button"
                            className="pos-card-add-button"
                            aria-label={`Agregar ${card.name}`}
                            onClick={() => onAddToSale?.({
                                id: card.id,
                                name: card.name,
                                qty: 1,
                                price: Number(card.price ?? 0),
                            })}
                        >
                            +
                        </button>
                        <div
                            className="pos-product-image"
                            style={{ backgroundImage: `url(${card.image || defaultImage})`, backgroundSize: 'cover', backgroundPosition: 'center' }}
                            aria-label={card.name}
                        />
                        <div className="pos-product-body">
                            <h3>{card.name}</h3>
                            <p>{card.setName}</p>
                            <div className="pos-card-meta-row">
                                <span>{card.tcg}</span>
                                <span>{card.quantity} en stock</span>
                            </div>
                            <div className="pos-product-meta">
                                <span>{card.isFoil ? 'Foil' : 'Normal'}</span>
                                <strong>{card.quantity > 0 ? 'Disponible' : 'Sin stock'}</strong>
                            </div>
                        </div>
                    </article>
                ))
            )}
        </div>
    )
}
