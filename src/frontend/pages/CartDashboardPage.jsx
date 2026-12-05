import { useMemo, useState } from 'react'
import { getApiUrl } from '../utils/host.js'

const API_URL = getApiUrl()

function CartDashboardPage({ cartItems, setCartItems, session = null, currency = 'USD', exchangeRate = 18.5, onContinueShopping }) {
    const [showCheckout, setShowCheckout] = useState(false)
    const [paymentMethod, setPaymentMethod] = useState('apartado')
    const [showCashOption, setShowCashOption] = useState(false)
    const [checkoutError, setCheckoutError] = useState('')
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [orderSuccess, setOrderSuccess] = useState(null)

    const subtotal = useMemo(
        () => cartItems.reduce((sum, item) => sum + Number(item.priceUsd ?? item.price ?? 0) * Number(item.quantity || 0), 0),
        [cartItems],
    )

    const updateQuantity = (itemId, delta) => {
        setCartItems((items) =>
            items
                .map((item) => (item.id === itemId ? { ...item, quantity: Math.max(1, Number(item.quantity || 1) + delta) } : item))
                .filter((item) => item.quantity > 0),
        )
    }

    const removeItem = (itemId) => {
        setCartItems((items) => items.filter((item) => item.id !== itemId))
    }

    const formatMoney = (amount) => {
        const numericAmount = Number(amount || 0)
        const displayAmount = currency === 'MXN' ? numericAmount * Number(exchangeRate || 18.5) : numericAmount

        return currency === 'MXN'
            ? `MXN $${displayAmount.toFixed(2)}`
            : `USD $${displayAmount.toFixed(2)}`
    }

    const handlePayNow = async () => {
        if (!cartItems.length) {
            setCheckoutError('Tu carrito está vacío.')
            return
        }

        try {
            setIsSubmitting(true)
            setCheckoutError('')

            const response = await fetch(`${API_URL}/api/admin/pending-payments`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    customer_name: session?.username || 'Cliente',
                    requested_by: session?.username || 'Cliente',
                    payment_method: paymentMethod,
                    payment_code: '',
                    currency,
                    notes: 'Pago desde carrito de compras',
                    items: cartItems.map((item) => ({
                        name: item.name,
                        type: item.itemType || item.type || 'card',
                        item_type: item.itemType || item.type || 'card',
                        product_type: item.productType || item.tcg || 'Magic',
                        product_id: item.productId ?? item.id ?? null,
                        item_id: item.productId ?? item.id ?? null,
                        quantity: Number(item.quantity || 1),
                        unit_price: Number(item.priceUsd ?? item.price ?? 0),
                        tcg: item.tcg || 'Magic',
                    })),
                }),
            })

            const data = await response.json().catch(() => ({}))

            if (!response.ok) {
                throw new Error(data?.message || 'No se pudo registrar el pago pendiente.')
            }

            setCartItems([])
            setShowCheckout(false)
            setPaymentMethod('apartado')
            setShowCashOption(false)
            setOrderSuccess({
                title: 'Producto apartado con éxito',
                message: 'Tu solicitud quedó registrada y está en espera de aprobación. El equipo revisará tu pedido y te confirmará la reserva.',
            })
        } catch (error) {
            setCheckoutError(error.message || 'No se pudo procesar el pago.')
        } finally {
            setIsSubmitting(false)
        }
    }

    return (
        <div className="dashboard-shell cart-dashboard-shell">
            <header className="dashboard-header cart-header-row">
                <div>
                    <p className="kicker">Carrito</p>
                    <h1>Carrito de compras</h1>
                </div>

                <div className="cart-header-actions">
                    <button type="button" className="secondary-action-button" onClick={onContinueShopping}>
                        Seguir comprando
                    </button>
                </div>
            </header>

            {orderSuccess && (
                <div className="order-success-banner" role="status" aria-live="polite">
                    <div className="order-success-icon">✓</div>
                    <div className="order-success-copy">
                        <h3>{orderSuccess.title}</h3>
                        <p>{orderSuccess.message}</p>
                    </div>
                    <button type="button" className="order-success-close" onClick={() => setOrderSuccess(null)}>
                        Cerrar
                    </button>
                </div>
            )}

            {cartItems.length === 0 ? (
                <div className="empty-cart-state">
                    <div className="empty-cart-card">
                        <h3>Tu carrito está vacío</h3>
                        <p>Aún no agregas artículos. Regresa a la tienda para continuar comprando.</p>
                        <button type="button" className="primary-action-button" onClick={onContinueShopping}>
                            Ir al Dashboard
                        </button>
                    </div>
                </div>
            ) : (
                <div className="cart-checkout-layout">
                    <section className="cart-list-panel">
                        <div className="panel-header-row">
                            <h2>Artículos</h2>
                            <span>{cartItems.reduce((count, item) => count + Number(item.quantity || 0), 0)} productos</span>
                        </div>

                        <div className="cart-items-list">
                            {cartItems.map((item) => (
                                <article key={`${item.id}-${item.set}`} className="cart-item-card">
                                    <img src={item.image} alt={item.name} />

                                    <div className="cart-item-copy">
                                        <div className="cart-item-topline">
                                            <h3>{item.name}</h3>
                                            <button type="button" className="remove-cart-item" onClick={() => removeItem(item.id)}>
                                                Eliminar
                                            </button>
                                        </div>

                                        <p>{item.set}</p>
                                        <small>{item.rarity || 'Carta'}</small>

                                        <div className="cart-item-bottomrow">
                                            <div className="quantity-control">
                                                <button type="button" onClick={() => updateQuantity(item.id, -1)}>-</button>
                                                <span>{Number(item.quantity || 0)}</span>
                                                <button type="button" onClick={() => updateQuantity(item.id, 1)}>+</button>
                                            </div>

                                            <strong>{formatMoney((Number(item.priceUsd ?? item.price ?? 0) * Number(item.quantity || 0)))}</strong>
                                        </div>
                                    </div>
                                </article>
                            ))}
                        </div>
                    </section>

                    <aside className="checkout-panel">
                        {showCheckout ? (
                            <>
                                <div className="checkout-section">
                                    <h3>Métodos de pago</h3>

                                    <label className="payment-option">
                                        <input
                                            type="radio"
                                            name="payment-method"
                                            value="apartado"
                                            checked={paymentMethod === 'apartado'}
                                            onChange={() => {
                                                setPaymentMethod('apartado')
                                                setShowCashOption(true)
                                            }}
                                        />
                                        <span>Apartado en tienda</span>
                                    </label>

                                    {showCashOption && (
                                        <label className="payment-option">
                                            <input
                                                type="radio"
                                                name="payment-method"
                                                value="efectivo"
                                                checked={paymentMethod === 'efectivo'}
                                                onChange={() => {
                                                    setPaymentMethod('efectivo')
                                                    setShowCashOption(true)
                                                }}
                                            />
                                            <span>Efectivo</span>
                                        </label>
                                    )}
                                </div>

                                <div className="checkout-section order-summary">
                                    <h3>Resumen</h3>
                                    {cartItems.map((item) => (
                                        <div key={`checkout-${item.id}-${item.set}`} className="checkout-item-row">
                                            <span>
                                                {item.name} x {item.quantity}
                                            </span>
                                            <strong>{formatMoney(Number(item.priceUsd ?? item.price ?? 0) * Number(item.quantity || 0))}</strong>
                                        </div>
                                    ))}

                                    <div className="checkout-total-row">
                                        <span>Total</span>
                                        <strong>{formatMoney(subtotal)}</strong>
                                    </div>
                                </div>

                                {checkoutError && <p className="checkout-error">{checkoutError}</p>}

                                <button type="button" className="primary-action-button full-width-button" onClick={handlePayNow} disabled={isSubmitting}>
                                    {isSubmitting ? 'Procesando...' : 'Pagar ahora'}
                                </button>
                            </>
                        ) : (
                            <>
                                <div className="checkout-summary-box">
                                    <span>Subtotal</span>
                                    <strong>{formatMoney(subtotal)}</strong>
                                </div>

                                <button type="button" className="primary-action-button full-width-button" onClick={() => setShowCheckout(true)}>
                                    Pagar
                                </button>
                            </>
                        )}
                    </aside>
                </div>
            )}
        </div>
    )
}

export default CartDashboardPage
