import { useEffect, useState } from 'react'
import LoginPage from './pages/LoginPage.jsx'
import DashboardHomeScreen from './pages/DashboardHomeScreen.jsx'
import DashboardPage from './pages/DashboardPage.jsx'
import OnePieceDashboardPage from './pages/OnePieceDashboardPage.jsx'
import DashboardProfileUser from './pages/DashboardProfileUser.jsx'
import AdminDashboard from './pages/AdminDashboard.jsx'
import CartDashboardPage from './pages/CartDashboardPage.jsx'
import NavigationTabs from './components/NavigationTabs.jsx'
import BrandLogo from './components/BrandLogo.jsx'
import { getApiUrl } from './utils/host.js'

const API_URL = getApiUrl()
const SESSION_KEY = 'thebasetcg_session'
const CART_KEY = 'thebasetcg_cart'
const DEFAULT_EXCHANGE_RATE = 18.5
const SESSION_TIMEOUT_MS = 40 * 60 * 1000

const NORMALIZED_CLIENT_ROLES = ['cliente', 'client']

const getSessionTimestamp = (session) => {
    const value = Number(session?.loggedAt ? new Date(session.loggedAt).getTime() : 0)
    return Number.isFinite(value) ? value : 0
}

const isSessionExpired = (session) => {
    if (!session || session.authenticated !== true) {
        return true
    }

    if (typeof session.username !== 'string' || session.username.trim().length === 0) {
        return true
    }

    if (typeof session.sessionToken !== 'string' || session.sessionToken.trim().length === 0) {
        return true
    }

    const elapsed = Date.now() - getSessionTimestamp(session)
    return elapsed > SESSION_TIMEOUT_MS
}

const readStoredSession = () => {
    try {
        const raw = localStorage.getItem(SESSION_KEY)
        if (!raw) {
            return null
        }

        const parsed = JSON.parse(raw)
        const isValid = parsed && parsed.authenticated === true && typeof parsed.username === 'string' && parsed.username.trim().length > 0

        if (!isValid || isSessionExpired(parsed)) {
            localStorage.removeItem(SESSION_KEY)
            return null
        }

        return parsed
    } catch (error) {
        localStorage.removeItem(SESSION_KEY)
        return null
    }
}

const normalizeRole = (role) => String(role || '').trim().toLowerCase()

const isValidSession = (session) => {
    return !!session && session.authenticated === true && typeof session.username === 'string' && session.username.trim().length > 0 && !isSessionExpired(session)
}

const isClientUser = (session) => {
    const role = normalizeRole(session?.role)
    return NORMALIZED_CLIENT_ROLES.includes(role) || role === ''
}

const isAdminUser = (session) => normalizeRole(session?.role) === 'admin'

const formatMoney = (amount, currency, exchangeRate) => {
    const numericAmount = Number(amount || 0)
    const displayAmount = currency === 'MXN' ? numericAmount * Number(exchangeRate || DEFAULT_EXCHANGE_RATE) : numericAmount

    return currency === 'MXN'
        ? `MXN $${displayAmount.toFixed(2)}`
        : `USD $${displayAmount.toFixed(2)}`
}

function App() {
    const [session, setSession] = useState(() => readStoredSession())
    const [activeTab, setActiveTab] = useState('home')
    const [cartOpen, setCartOpen] = useState(false)
    const [currency, setCurrency] = useState('USD')
    const [exchangeRate, setExchangeRate] = useState(DEFAULT_EXCHANGE_RATE)
    const [cartItems, setCartItems] = useState(() => {
        try {
            const savedCart = localStorage.getItem(CART_KEY)
            return savedCart ? JSON.parse(savedCart) : []
        } catch (error) {
            return []
        }
    })

    useEffect(() => {
        if (session && session.authenticated === true && !isSessionExpired(session)) {
            localStorage.setItem(SESSION_KEY, JSON.stringify(session))
        } else {
            localStorage.removeItem(SESSION_KEY)
        }
    }, [session])

    useEffect(() => {
        if (!session || !session.authenticated || !session.sessionToken) {
            return undefined
        }

        const validateServerSession = async () => {
            try {
                const response = await fetch(`${API_URL}/api/auth/session-status?username=${encodeURIComponent(session.username)}&token=${encodeURIComponent(session.sessionToken)}`)
                const data = await response.json()

                if (!response.ok || !data?.ok || data.forceLogout) {
                    handleLogout('session-invalidated')
                    return
                }
            } catch (error) {
                // Ignorar errores temporales del backend; la sesión local sigue siendo válida.
            }
        }

        validateServerSession()

        const timer = window.setInterval(() => {
            if (isSessionExpired(session)) {
                handleLogout('session-expired')
                return
            }

            validateServerSession()
        }, 15000)

        return () => window.clearInterval(timer)
    }, [session])

    useEffect(() => {
        localStorage.setItem(CART_KEY, JSON.stringify(cartItems))
    }, [cartItems])

    useEffect(() => {
        const loadExchangeRate = async () => {
            try {
                const response = await fetch(`${API_URL}/api/currency/rate`)
                if (!response.ok) {
                    return
                }

                const data = await response.json()
                if (data && Number(data.rate) > 0) {
                    setExchangeRate(Number(data.rate))
                }
            } catch (error) {
                setExchangeRate(DEFAULT_EXCHANGE_RATE)
            }
        }

        loadExchangeRate()
    }, [])

    const handleLogin = (userData) => {
        const role = normalizeRole(userData?.role || userData?.user?.role || 'cliente')
        const nextSession = {
            username: String(userData?.username || userData?.user?.username || '').trim(),
            sessionToken: String(userData?.sessionToken || '').trim(),
            role,
            authenticated: true,
            loggedAt: userData?.loggedAt || new Date().toISOString(),
        }

        if (!nextSession.username || !nextSession.sessionToken) {
            return
        }

        setActiveTab('home')
        setSession(nextSession)
    }

    const handleLogout = async (reason = '') => {
        try {
            await fetch(`${API_URL}/api/auth/logout`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ username: session?.username || '', token: session?.sessionToken || '' }),
            })
        } catch (error) {
            // Ignorar cierre del servidor si la API no está disponible; la sesión local siempre se invalida.
        }

        if (reason === 'session-invalidated') {
            window.alert('Se cerró la sesión porque se inició desde otro dispositivo.')
        }

        setActiveTab('home')
        setSession(null)
        setCartItems([])
        setCartOpen(false)
        localStorage.removeItem(SESSION_KEY)
        localStorage.removeItem(CART_KEY)
    }

    const toggleCurrency = () => {
        setCurrency((current) => (current === 'USD' ? 'MXN' : 'USD'))
    }

    const cartCount = cartItems.reduce((count, item) => count + Number(item.quantity || 0), 0)
    const subtotal = cartItems.reduce((sum, item) => {
        const priceUsd = Number(item.priceUsd ?? item.price ?? 0)
        return sum + priceUsd * Number(item.quantity || 0)
    }, 0)
    const authenticated = isValidSession(session)

    if (!authenticated) {
        return <LoginPage onLogin={handleLogin} />
    }

    if (isAdminUser(session)) {
        return <AdminDashboard session={session} onLogout={handleLogout} />
    }

    if (!isClientUser(session)) {
        return <LoginPage onLogin={handleLogin} />
    }

    return (
        <div className="main-app-shell">
            <header className="app-topbar">
                <BrandLogo className="app-brand" alt="The Base TCG" onClick={() => setActiveTab('home')} />
                <NavigationTabs
                    activeTab={activeTab}
                    onTabChange={(tabId) => {
                        setActiveTab(tabId)
                        setCartOpen(false)
                    }}
                    session={session}
                    onLogout={handleLogout}
                    cartCount={cartCount}
                    cartOpen={cartOpen}
                    onToggleCart={() => {
                        setActiveTab('cart')
                        setCartOpen(false)
                    }}
                    currency={currency}
                    onToggleCurrency={toggleCurrency}
                />
            </header>

            {activeTab === 'home' ? (
                <DashboardHomeScreen />
            ) : activeTab === 'cart' ? (
                <CartDashboardPage
                    cartItems={cartItems}
                    setCartItems={setCartItems}
                    session={session}
                    currency={currency}
                    exchangeRate={exchangeRate}
                    onContinueShopping={() => {
                        setActiveTab('home')
                        setCartOpen(false)
                    }}
                />
            ) : activeTab === 'magic' ? (
                <DashboardPage
                    session={session}
                    cartItems={cartItems}
                    setCartItems={setCartItems}
                    currency={currency}
                    exchangeRate={exchangeRate}
                />
            ) : activeTab === 'profile' ? (
                <DashboardProfileUser session={session} />
            ) : (
                <OnePieceDashboardPage
                    session={session}
                    cartItems={cartItems}
                    setCartItems={setCartItems}
                    currency={currency}
                    exchangeRate={exchangeRate}
                />
            )}
        </div>
    )
}

export default App
