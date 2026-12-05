import { useEffect, useState } from 'react'
import { getApiUrl } from '../utils/host.js'

const API_URL = getApiUrl()
const defaultImage = 'https://placehold.co/500x700/f2efe9/49515c?text=Sellado'

export default function ProductoSelladoPage({ onAddToSale }) {
    const [sealedProducts, setSealedProducts] = useState([])
    const [loading, setLoading] = useState(true)

    useEffect(() => {
        let isMounted = true

        const loadSealedProducts = async () => {
            try {
                const response = await fetch(`${API_URL}/api/admin/inventory`)
                if (!response.ok) {
                    throw new Error('No se pudo cargar los productos sellados')
                }

                const data = await response.json()
                const products = Array.isArray(data?.sealedProducts) ? data.sealedProducts : []

                if (!isMounted) {
                    return
                }

                setSealedProducts(
                    products.map((product, index) => ({
                        id: product.id ?? `${product.name ?? 'sealed'}-${index}`,
                        name: product.name || 'Producto sellado',
                        category: product.category || 'sealed_product',
                        description: product.description || 'Producto sellado disponible',
                        price: Number(product.price ?? 0),
                        stock: Number(product.stock ?? 0),
                        image: product.image_url || defaultImage,
                    })),
                )
            } catch (error) {
                if (isMounted) {
                    setSealedProducts([])
                }
            } finally {
                if (isMounted) {
                    setLoading(false)
                }
            }
        }

        loadSealedProducts()
        return () => {
            isMounted = false
        }
    }, [])

    return (
        <div className="pos-product-grid">
            {loading ? (
                <div className="pos-empty-state">Cargando productos sellados...</div>
            ) : sealedProducts.length === 0 ? (
                <div className="pos-empty-state">No hay productos sellados.</div>
            ) : (
                sealedProducts.map((product) => (
                    <article key={product.id} className="pos-product-card">
                        <button
                            type="button"
                            className="pos-card-add-button"
                            aria-label={`Agregar ${product.name}`}
                            onClick={() => onAddToSale?.({
                                id: product.id,
                                name: product.name,
                                qty: 1,
                                price: Number(product.price ?? 0),
                            })}
                        >
                            +
                        </button>
                        <div
                            className="pos-product-image"
                            style={{ backgroundImage: `url(${product.image || defaultImage})`, backgroundSize: 'cover', backgroundPosition: 'center' }}
                            aria-label={product.name}
                        />
                        <div className="pos-product-body">
                            <h3>{product.name}</h3>
                            <p>{product.category}</p>
                            <div className="pos-card-meta-row">
                                <span>{product.stock} en stock</span>
                                <span>{product.description}</span>
                            </div>
                            <div className="pos-product-meta">
                                <span>Sellado</span>
                                <strong>{`$${Number(product.price || 0).toFixed(2)}`}</strong>
                            </div>
                        </div>
                    </article>
                ))
            )}
        </div>
    )
}
