import { useState } from 'react'
import BrandLogo from '../components/BrandLogo.jsx'
import { getApiUrl } from '../utils/host.js'

const API_URL = getApiUrl()

const FALLING_CARDS = [
    { side: 'left', x: 6, y: 12, delay: 0, duration: 3.4, rotate: -26 },
    { side: 'left', x: 15, y: 26, delay: 0.4, duration: 3.1, rotate: -18 },
    { side: 'left', x: 20, y: 18, delay: 0.9, duration: 3.6, rotate: -32 },
    { side: 'left', x: 32, y: 10, delay: 1.2, duration: 3.2, rotate: -14 },
    { side: 'right', x: 72, y: 20, delay: 0.3, duration: 3.5, rotate: 22 },
    { side: 'right', x: 80, y: 14, delay: 0.8, duration: 3.8, rotate: 30 },
    { side: 'right', x: 88, y: 24, delay: 1.4, duration: 3.1, rotate: 18 },
    { side: 'right', x: 94, y: 10, delay: 1.8, duration: 3.6, rotate: 28 },
    { side: 'left', x: 8, y: 38, delay: 1.6, duration: 3.7, rotate: -24 },
    { side: 'right', x: 78, y: 38, delay: 1.1, duration: 3.3, rotate: 20 },
    { side: 'left', x: 28, y: 48, delay: 2.2, duration: 3.9, rotate: -16 },
    { side: 'right', x: 86, y: 46, delay: 2.5, duration: 3.5, rotate: 26 },
]

function LoginPage({ onLogin }) {
    const [form, setForm] = useState({ username: '', password: '' })
    const [error, setError] = useState('')
    const [showPassword, setShowPassword] = useState(false)

    const handleChange = (event) => {
        const { name, value } = event.target
        setForm((current) => ({ ...current, [name]: value }))
        setError('')
    }

    const handleSubmit = async (event) => {
        event.preventDefault()

        const username = form.username.trim()
        const password = form.password.trim()

        if (!username || !password) {
            setError('Debes ingresar usuario y contraseña para continuar.')
            return
        }

        try {
            const response = await fetch(`${API_URL}/api/auth`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ username, password }),
            })

            const data = await response.json()

            if (!response.ok) {
                throw new Error(data?.message || 'Credenciales inválidas.')
            }

            onLogin({
                username: data.user?.username || username,
                sessionToken: data.sessionToken || '',
                role: data.user?.role || 'cliente',
                authenticated: true,
                loggedAt: new Date().toISOString(),
            })
        } catch (loginError) {
            setError(loginError.message || 'No se pudo iniciar sesión.')
        }
    }

    return (
        <div className="login-shell">
            <div className="login-falling-cards" aria-hidden="true">
                {FALLING_CARDS.map((card, index) => (
                    <span
                        key={`${card.side}-${index}`}
                        className={`card-fall ${card.side}`}
                        style={{
                            '--x': `${card.x}%`,
                            '--y': `${card.y}%`,
                            '--delay': `${card.delay}s`,
                            '--duration': `${card.duration}s`,
                            '--rotation': `${card.rotate}deg`,
                        }}
                    />
                ))}
            </div>

            <div className="login-card">
                <div className="login-header">
                    <BrandLogo className="login-brand" alt="The Base TCG" />
                    <h1>Acceso al panel</h1>
                </div>

                <form className="login-form" onSubmit={handleSubmit}>
                    <label>
                        <span>Usuario</span>
                        <input
                            type="text"
                            name="username"
                            value={form.username}
                            onChange={handleChange}
                            placeholder="admin"
                        />
                    </label>

                    <label>
                        <span>Contraseña</span>
                        <div className="password-field-wrap">
                            <input
                                type={showPassword ? 'text' : 'password'}
                                name="password"
                                value={form.password}
                                onChange={handleChange}
                                placeholder="••••••••"
                            />
                            <button
                                type="button"
                                className="password-toggle-button"
                                aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                                onClick={() => setShowPassword((current) => !current)}
                            >
                                {showPassword ? '🙈' : '👁️'}
                            </button>
                        </div>
                    </label>

                    {error && <div className="login-error">{error}</div>}

                    <button type="submit" className="login-button">
                        Iniciar sesión
                    </button>
                </form>

                <div className="login-hint">
                    <strong>Demo:</strong> admin / admin1234
                </div>
            </div>
        </div>
    )
}

export default LoginPage
