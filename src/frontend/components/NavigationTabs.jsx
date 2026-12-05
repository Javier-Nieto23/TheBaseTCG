import { useEffect, useRef, useState } from 'react'

const NAV_ITEMS = [
    { id: 'magic', label: 'Magic: The Gathering' },
    { id: 'op', label: 'One Piece' },
]

const PRODUCT_GROUPS = {
    magic: [
        { id: 'magic-sealed', label: 'Producto sellado' },
        { id: 'magic-precon', label: 'Precon' },
    ],
    op: [
        { id: 'op-sealed', label: 'Producto sellado' },
        { id: 'op-starter', label: 'Starter Deck' },
    ],
}

function NavigationTabs({
    activeTab,
    onTabChange,
    session,
    onLogout,
    cartCount,
    cartOpen,
    onToggleCart,
    currency,
    onToggleCurrency,
}) {
    const [openMenu, setOpenMenu] = useState(null)
    const [productGroup, setProductGroup] = useState(null)
    const navRef = useRef(null)
    const currentItem = NAV_ITEMS.find((item) => item.id === activeTab) || NAV_ITEMS[0]
    const isClientSession = ['cliente', 'client'].includes(String(session?.role || '').trim().toLowerCase())

    useEffect(() => {
        function handleClickOutside(event) {
            if (navRef.current && !navRef.current.contains(event.target)) {
                setOpenMenu(null)
                setProductGroup(null)
            }
        }

        document.addEventListener('mousedown', handleClickOutside)
        return () => document.removeEventListener('mousedown', handleClickOutside)
    }, [])

    const handleMenuSelect = (tabId) => {
        onTabChange(tabId)
        setOpenMenu(null)
        setProductGroup(null)
    }

    const handleProductGroup = (groupKey) => {
        setProductGroup((current) => (current === groupKey ? null : groupKey))
    }

    return (
        <nav className="main-nav" aria-label="Navegación principal" ref={navRef}>
            <div className="nav-tabs" role="tablist" aria-label="Selector de navegación">
                <div className={`tcg-menu ${openMenu === 'tcg' ? 'open' : ''}`}>
                    <button
                        type="button"
                        className="tcg-menu-trigger"
                        aria-label="Abrir selector de TCG"
                        aria-expanded={openMenu === 'tcg'}
                        onClick={() => setOpenMenu((current) => (current === 'tcg' ? null : 'tcg'))}
                    >
                        <span className="tcg-tabs-label">TCG</span>
                        <span className="tcg-caret" aria-hidden="true">▾</span>
                    </button>

                    <div className="tcg-menu-panel" role="menu">
                        {NAV_ITEMS.map((item) => (
                            <button
                                key={item.id}
                                type="button"
                                role="menuitem"
                                className={`tcg-menu-item ${activeTab === item.id ? 'active' : ''}`}
                                onClick={() => handleMenuSelect(item.id)}
                            >
                                {item.label}
                            </button>
                        ))}
                    </div>
                </div>

                <div className={`tcg-menu product-menu ${openMenu === 'products' ? 'open' : ''}`}>
                    <button
                        type="button"
                        className="tcg-menu-trigger"
                        aria-label="Abrir selector de productos"
                        aria-expanded={openMenu === 'products'}
                        onClick={() => setOpenMenu((current) => (current === 'products' ? null : 'products'))}
                    >
                        <span className="tcg-tabs-label product-tabs-label">Productos</span>
                        <span className="tcg-caret" aria-hidden="true">▾</span>
                    </button>

                    <div className="tcg-menu-panel product-panel" role="menu">
                        {Object.entries(PRODUCT_GROUPS).map(([groupKey, items]) => (
                            <div key={groupKey} className="product-group">
                                <div className="product-group-item">
                                    <button
                                        type="button"
                                        className="product-group-trigger"
                                        onClick={() => handleProductGroup(groupKey)}
                                        onMouseEnter={() => setProductGroup(groupKey)}
                                    >
                                        {groupKey === 'magic' ? 'Magic: The Gathering' : 'One Piece'}
                                        <span className="tcg-caret" aria-hidden="true">▾</span>
                                    </button>

                                    {productGroup === groupKey && (
                                        <div className="product-submenu">
                                            {items.map((item) => (
                                                <button
                                                    key={item.id}
                                                    type="button"
                                                    className="tcg-menu-item product-item"
                                                    onClick={() => setOpenMenu(null)}
                                                >
                                                    {item.label}
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            <div className="nav-actions">
                <button type="button" className="currency-toggle" onClick={onToggleCurrency}>
                    {currency === 'USD' ? 'USD' : 'MXN'}
                </button>

                <button
                    type="button"
                    className={`cart-button ${activeTab === 'cart' ? 'active' : ''}`}
                    onClick={onToggleCart}
                    aria-label="Ir al carrito"
                >
                    <span className="cart-icon">🛒</span>
                    {cartCount > 0 && <span className="cart-badge">{cartCount}</span>}
                </button>

                {isClientSession && (
                    <button type="button" className={`profile-button ${activeTab === 'profile' ? 'active' : ''}`} onClick={() => onTabChange('profile')}>
                        Perfil
                    </button>
                )}

                <div className="header-user">{session?.username || 'Usuario'}</div>
                <button type="button" className="logout-button" onClick={onLogout}>
                    Cerrar sesión
                </button>
            </div>
        </nav>
    )
}

export default NavigationTabs
