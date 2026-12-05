const MOCK_RANKING = [
    { name: 'Yamato', tcg: 'One Piece', wins: 18, points: 1420 },
    { name: 'Monkey D. Luffy', tcg: 'One Piece', wins: 14, points: 1285 },
    { name: 'Kaido', tcg: 'One Piece', wins: 10, points: 1120 },
]

const MOCK_MATCHES = [
    { id: 1, tcg: 'One Piece', opponent: 'Rey del Templo', result: 'Victoria', card: 'Yamato', date: '02 Oct 2026' },
    { id: 2, tcg: 'One Piece', opponent: 'Brawl Club', result: 'Derrota', card: 'Zoro', date: '28 Sep 2026' },
    { id: 3, tcg: 'Magic', opponent: 'Night Wizards', result: 'Victoria', card: 'Fable of the Mirror-Breaker', date: '21 Sep 2026' },
]

function DashboardProfileUser({ session }) {
    const username = session?.username || 'Cliente'
    const fullName = session?.full_name || session?.username || 'Usuario sin nombre'
    const preferredTcg = 'One Piece'

    return (
        <div className="profile-dashboard-shell">
            <section className="profile-hero-card">
                <div className="profile-avatar">{username.charAt(0).toUpperCase()}</div>

                <div className="profile-identity">
                    <p className="profile-eyebrow">Perfil del cliente</p>
                    <h1>{fullName}</h1>
                    <p className="profile-subtitle">@{username} · Jugador activo · {preferredTcg}</p>
                </div>

                <div className="profile-badge-wrap">
                    <span className="profile-badge">Nivel 28</span>
                    <span className="profile-badge accent">Top 5</span>
                </div>
            </section>

            <section className="profile-summary-grid">
                <article className="profile-stat-card">
                    <span>Partidas</span>
                    <strong>84</strong>
                    <small>Totales</small>
                </article>

                <article className="profile-stat-card">
                    <span>Victorias</span>
                    <strong>57</strong>
                    <small>67.8%</small>
                </article>

                <article className="profile-stat-card">
                    <span>Ranking</span>
                    <strong>#12</strong>
                    <small>Global</small>
                </article>

                <article className="profile-stat-card">
                    <span>TCG favorito</span>
                    <strong>One Piece</strong>
                    <small>Serie principal</small>
                </article>
            </section>

            <section className="profile-content-grid">
                <div className="profile-panel">
                    <div className="profile-panel-header">
                        <h2>Datos personales</h2>
                    </div>

                    <div className="profile-field-list">
                        <div className="profile-field-row">
                            <span>Usuario</span>
                            <strong>{username}</strong>
                        </div>
                        <div className="profile-field-row">
                            <span>Nombre</span>
                            <strong>{fullName}</strong>
                        </div>
                        <div className="profile-field-row">
                            <span>Correo</span>
                            <strong>{session?.email || 'cliente@thebasetcg.com'}</strong>
                        </div>
                        <div className="profile-field-row">
                            <span>TCG preferido</span>
                            <strong>{preferredTcg}</strong>
                        </div>
                    </div>
                </div>

                <div className="profile-panel">
                    <div className="profile-panel-header">
                        <h2>Top ranking</h2>
                    </div>

                    <div className="profile-ranking-list">
                        {MOCK_RANKING.map((entry, index) => (
                            <div key={entry.name} className="ranking-item">
                                <span className="ranking-position">#{index + 1}</span>
                                <div className="ranking-copy">
                                    <strong>{entry.name}</strong>
                                    <small>{entry.tcg}</small>
                                </div>
                                <div className="ranking-score">
                                    <strong>{entry.points}</strong>
                                    <small>{entry.wins} wins</small>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            <section className="profile-panel wide-panel">
                <div className="profile-panel-header">
                    <h2>Historial de matches</h2>
                </div>

                <div className="match-history-table">
                    <div className="match-history-head">
                        <span>TCG</span>
                        <span>Oponente</span>
                        <span>Carta</span>
                        <span>Resultado</span>
                        <span>Fecha</span>
                    </div>

                    {MOCK_MATCHES.map((match) => (
                        <div key={match.id} className="match-history-row">
                            <span>{match.tcg}</span>
                            <span>{match.opponent}</span>
                            <span>{match.card}</span>
                            <span className={match.result === 'Victoria' ? 'result-win' : 'result-loss'}>{match.result}</span>
                            <span>{match.date}</span>
                        </div>
                    ))}
                </div>
            </section>
        </div>
    )
}

export default DashboardProfileUser
