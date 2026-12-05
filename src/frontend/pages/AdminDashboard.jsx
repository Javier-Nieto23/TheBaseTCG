import { useState } from 'react'
import './AdminDashboard.css'
import MagicCardsDashboard from './MagicCardsDashboard.jsx'
import ProductoSelladoPage from './ProductoSelladoPage.jsx'

const navItems = ['home', 'inventory', 'sales', 'report', 'settings']

export default function AdminDashboard() {
    const [activeView, setActiveView] = useState('magic')
    const [saleItems, setSaleItems] = useState([])

    const handleAddToSale = (item) => {
        const normalizedItem = {
            id: item.id,
            name: item.name,
            qty: Number(item.qty || 1),
            price: Number(item.price || 0),
        }

        setSaleItems((currentItems) => {
            const itemIndex = currentItems.findIndex((saleItem) => saleItem.id === normalizedItem.id)

            if (itemIndex === -1) {
                return [...currentItems, normalizedItem]
            }

            const updatedItems = [...currentItems]
            updatedItems[itemIndex] = {
                ...updatedItems[itemIndex],
                qty: Number(updatedItems[itemIndex].qty || 0) + normalizedItem.qty,
            }
            return updatedItems
        })
    }

    const totalAmount = saleItems.reduce((sum, item) => sum + Number(item.price || 0) * Number(item.qty || 1), 0)

    const amountLabel = `$${totalAmount.toFixed(2)}`

    return (
        <div className="pos-dashboard-shell">
            <aside className="pos-sidebar pos-sidebar-left">
                <div className="pos-sidebar-inner">
                    <div className="pos-brandmark">
                        <span>TB</span>
                    </div>

                    <nav className="pos-sidebar-nav" aria-label="Sidebar menu">
                        {navItems.map((item, index) => (
                            <button
                                key={item}
                                type="button"
                                className={`pos-nav-button ${index === 0 ? 'is-active' : ''}`}
                                aria-label={item}
                            >
                                {index === 0 ? '⌂' : index === 1 ? '▣' : index === 2 ? '◫' : index === 3 ? '◌' : '⚙'}
                            </button>
                        ))}
                    </nav>

                    <button type="button" className="pos-logout-button" aria-label="Logout">⏻</button>
                </div>
            </aside>

            <main className="pos-main-panel">
                <header className="pos-main-header">
                    <div>
                        <span className="pos-kicker">Inventory</span>
                        <h1>{activeView === 'magic' ? 'Inventory cards' : 'Producto sellado'}</h1>
                    </div>
                    <label className="pos-search-box">
                        <span aria-hidden="true">⌕</span>
                        <input type="text" placeholder="Buscar carta o set" />
                    </label>
                </header>

                <div className="pos-top-actions" aria-label="Tipo de inventario">
                    <button
                        type="button"
                        className={`pos-filter-button ${activeView === 'magic' ? 'is-active' : ''}`}
                        onClick={() => setActiveView('magic')}
                    >
                        Magic
                    </button>
                    <button
                        type="button"
                        className={`pos-filter-button ${activeView === 'sealed' ? 'is-active' : ''}`}
                        onClick={() => setActiveView('sealed')}
                    >
                        Producto sellado
                    </button>
                </div>

                {activeView === 'magic' ? <MagicCardsDashboard onAddToSale={handleAddToSale} /> : <ProductoSelladoPage onAddToSale={handleAddToSale} />}
            </main>

            <aside className="pos-checkout-panel pos-sidebar-right">
                <div className="pos-checkout-header">
                    <div className="pos-tab-chip">Tab #1</div>

                </div>

                <div className="pos-bill-section">
                    <h3>Venta</h3>
                    <ul className="pos-bill-list">
                        {saleItems.map((item, index) => (
                            <li key={`${item.name}-${index}`}>
                                <span>{item.name}</span>
                                <strong>{`$${(Number(item.price || 0) * Number(item.qty || 1)).toFixed(2)}`}</strong>
                            </li>
                        ))}
                    </ul>
                </div>

                <div className="pos-totals-block">
                    <div className="pos-total-row is-grand">
                        <span>Total</span>
                        <strong>{amountLabel}</strong>
                    </div>
                </div>

                <div className="pos-payment-block">
                    <h3>Método de pago</h3>
                    <div className="pos-payment-buttons">
                        <button type="button" className="pos-payment-button is-active">
                            <span className="pos-method-icon">$</span>
                            <span>Efectivo</span>
                        </button>
                        <button type="button" className="pos-payment-button">
                            <span className="pos-method-icon">◉</span>
                            <span>Tarjeta</span>
                        </button>
                        <button type="button" className="pos-payment-button">
                            <span className="pos-method-icon">◍</span>
                            <span>Transfer</span>
                        </button>
                    </div>
                </div>

                <button type="button" className="pos-charge-button">Cobrar {amountLabel}</button>
            </aside>
        </div>
    )
}
