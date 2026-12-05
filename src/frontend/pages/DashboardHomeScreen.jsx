import { useEffect, useMemo, useState } from 'react'
import { getApiUrl } from '../utils/host.js'

const API_URL = getApiUrl()

const HOME_IMAGES = [
    '/HomeScreen/796903045_18185686861406318_1435888578577988453_n.jpg',
    '/HomeScreen/825278732_2498749430632785_1566399206831054854_n.jpg',
    '/HomeScreen/825292146_922934510556677_5945955393640960810_n.jpg',
    '/HomeScreen/825292272_1620337303070843_2264025051155461080_n.jpg',
    '/HomeScreen/825336490_1106862721834526_965368091902514020_n.jpg',
    '/HomeScreen/825340353_1800166254501796_940946351568779256_n.jpg',
    '/HomeScreen/825351629_1756143268826147_6802462829740725565_n.jpg',
]

const DAY_ORDER = ['LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO', 'DOMINGO']

const DAY_SHORT = {
    LUNES: 'LUN',
    MARTES: 'MAR',
    MIERCOLES: 'MIE',
    JUEVES: 'JUE',
    VIERNES: 'VIE',
    SABADO: 'SAB',
    DOMINGO: 'DOM',
}

const ACCENT_BY_TCG = {
    MAGIC: 'magic',
    ONEPIECE: 'one-piece',
    'ONE PIECE': 'one-piece',
    POKEMON: 'pokemon',
    GUNDAM: 'gundam',
    WARHAMMER: 'warhammer',
    RIFTBOUND: 'riftbound',
    LEVEL: 'level',
}

const normalizeDayKey = (value) => {
    const text = String(value || '').trim().toUpperCase().replace(/[^A-Z]/g, '')
    if (!text) {
        return ''
    }

    const directMatch = DAY_ORDER.find((day) => day.replace(/[^A-Z]/g, '') === text)
    if (directMatch) {
        return directMatch
    }

    const aliases = {
        LUN: 'LUNES',
        MAR: 'MARTES',
        MIE: 'MIERCOLES',
        JUE: 'JUEVES',
        VIE: 'VIERNES',
        SAB: 'SABADO',
        DOM: 'DOMINGO',
    }

    return aliases[text] || text
}

const resolveAccent = (tcgName, title) => {
    const merged = `${tcgName || ''} ${title || ''}`.toUpperCase()
    const matches = Object.entries(ACCENT_BY_TCG).find(([key]) => merged.includes(key))
    return matches ? matches[1] : 'magic'
}

const buildScheduleFromDb = (events = []) => {
    if (!Array.isArray(events) || events.length === 0) {
        return []
    }

    const grouped = new Map()

    for (const event of events) {
        const dayKey = normalizeDayKey(event?.day_of_week)
        if (!dayKey) {
            continue
        }

        const dayEvents = grouped.get(dayKey) || []
        dayEvents.push({
            id: event?.id ?? `${dayKey}-${event?.title ?? 'evento'}`,
            label: String(event?.title || event?.tcg_name || 'Evento').trim(),
            subtitle: String(event?.subtitle || event?.tcg_name || 'Card Game').trim(),
            time: String(event?.event_time || 'ALL DAY').trim(),
            accent: resolveAccent(event?.tcg_name, event?.title),
            button: 'Inscribirse',
        })
        grouped.set(dayKey, dayEvents)
    }

    return DAY_ORDER.map((day) => ({
        day: DAY_SHORT[day] || day.slice(0, 3).toUpperCase(),
        events: grouped.get(day) || [],
    })).filter((group) => group.events.length > 0)
}

const SCHEDULE_ITEMS = [
    {
        day: 'LUN',
        events: [
            { id: 'lun-gundam', label: 'Gundam', subtitle: 'Card Game', time: '7:30PM', accent: 'gundam', button: 'Inscribirse' },
        ],
    },
    {
        day: 'MAR',
        events: [
            { id: 'mar-one-piece', label: 'One Piece', subtitle: 'Card Game', time: '7:00PM', accent: 'one-piece', button: 'Inscribirse' },
            { id: 'mar-pokemon', label: 'Pokémon', subtitle: 'Trading Card Game', time: '7:00PM', accent: 'pokemon', button: 'Inscribirse' },
        ],
    },
    {
        day: 'MIE',
        events: [
            { id: 'mie-one-piece', label: 'One Piece', subtitle: 'Card Game', time: '7:30PM', accent: 'one-piece', button: 'Inscribirse' },
            { id: 'mie-warhammer', label: 'Warhammer', subtitle: '40,000', time: 'ALL DAY', accent: 'warhammer', button: 'Inscribirse' },
        ],
    },
    {
        day: 'JUE',
        events: [
            { id: 'jue-magic', label: 'Magic', subtitle: 'The Gathering', time: '6PM-10PM', accent: 'magic', button: 'Inscribirse' },
            { id: 'jue-riftbound', label: 'Riftbound', subtitle: 'League', time: '7:00PM', accent: 'riftbound', button: 'Inscribirse' },
            { id: 'jue-level-up', label: 'Level Up', subtitle: 'Open League', time: '6:30PM-8:30PM', accent: 'level', button: 'Inscribirse' },
            { id: 'jue-gundam', label: 'Gundam', subtitle: 'Card Game', time: '7:30PM', accent: 'gundam', button: 'Inscribirse' },
        ],
    },
    {
        day: 'VIE',
        events: [
            { id: 'vie-magic', label: 'Magic', subtitle: 'The Gathering', time: '6PM-12AM', accent: 'magic', button: 'Inscribirse' },
            { id: 'vie-riftbound', label: 'Riftbound', subtitle: 'League', time: '7:30PM', accent: 'riftbound', button: 'Inscribirse' },
        ],
    },
    {
        day: 'SAB',
        events: [
            { id: 'sab-one-piece', label: 'One Piece', subtitle: 'Card Game', time: '6:00PM', accent: 'one-piece', button: 'Inscribirse' },
            { id: 'sab-pokemon', label: 'Pokémon', subtitle: 'Trading Card Game', time: '7:00PM', accent: 'pokemon', button: 'Inscribirse' },
            { id: 'sab-warhammer', label: 'Warhammer', subtitle: '40,000', time: 'ALL DAY', accent: 'warhammer', button: 'Inscribirse' },
            { id: 'sab-magic', label: 'Magic', subtitle: 'The Gathering', time: 'ALL DAY', accent: 'magic', button: 'Inscribirse' },
        ],
    },
]

function DashboardHomeScreen() {
    const [pendingEnrollment, setPendingEnrollment] = useState('')
    const [scheduleItems, setScheduleItems] = useState(SCHEDULE_ITEMS)
    const carouselImages = useMemo(() => [...HOME_IMAGES, ...HOME_IMAGES], [])

    useEffect(() => {
        const loadSchedule = async () => {
            try {
                const response = await fetch(`${API_URL}/api/admin/calendar`)
                if (!response.ok) {
                    return
                }

                const data = await response.json()
                const nextSchedule = buildScheduleFromDb(data)
                if (nextSchedule.length > 0) {
                    setScheduleItems(nextSchedule)
                }
            } catch (error) {
                setScheduleItems(SCHEDULE_ITEMS)
            }
        }

        loadSchedule()
    }, [])

    const handleEnroll = (eventName, dayLabel) => {
        setPendingEnrollment(`${dayLabel} • ${eventName}`)
    }

    return (
        <div className="portal-dashboard">
            <section className="portal-carousel-shell" aria-label="Eventos destacados">
                <div className="carousel-track">
                    {carouselImages.map((image, index) => (
                        <div key={`${image}-${index}`} className="carousel-slide">
                            <img src={image} alt={`Evento destacado ${index + 1}`} />
                        </div>
                    ))}
                </div>
            </section>

            <section className="portal-schedule">
                <h2 className="schedule-title">THE SCHEDULE</h2>

                <div className="schedule-board">
                    {scheduleItems.map((dayGroup) => (
                        <div key={dayGroup.day} className="schedule-row">
                            <div className="schedule-day">{dayGroup.day}</div>

                            <div className="schedule-events">
                                {dayGroup.events.map((event) => (
                                    <div key={event.id} className={`event-pill ${event.accent}`}>
                                        <div className="event-meta">
                                            <span className="event-brand">{event.label}</span>
                                            <small>{event.subtitle}</small>
                                        </div>

                                        <div className="event-time">{event.time}</div>

                                        <button type="button" className="enroll-button" onClick={() => handleEnroll(event.label, dayGroup.day)}>
                                            {event.button}
                                        </button>
                                    </div>
                                ))}
                            </div>
                        </div>
                    ))}
                </div>
            </section>

            {pendingEnrollment && (
                <div className="enroll-feedback" role="status" aria-live="polite">
                    Inscripción seleccionada: {pendingEnrollment}
                </div>
            )}
        </div>
    )
}

export default DashboardHomeScreen
