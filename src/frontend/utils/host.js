export const resolveApiBaseUrl = () => {
    const envUrl = import.meta.env.VITE_API_URL
    if (envUrl && String(envUrl).trim()) {
        return String(envUrl).trim().replace(/\/$/, '')
    }

    if (typeof window === 'undefined') {
        return 'http://localhost:4100'
    }

    const { hostname, protocol } = window.location
    const normalizedHost = hostname || 'localhost'
    const isLocalHost = ['localhost', '127.0.0.1', '::1'].includes(normalizedHost)

    if (isLocalHost) {
        return `http://${normalizedHost}:4100`
    }

    if (normalizedHost.endsWith('.loca.lt')) {
        return 'https://thebasetcg-api.loca.lt'
    }

    const protocolPrefix = protocol === 'https:' ? 'https' : 'http'
    return `${protocolPrefix}://${normalizedHost}:4100`
}

export const getApiUrl = (path = '') => {
    const baseUrl = resolveApiBaseUrl().replace(/\/$/, '')
    const normalizedPath = path ? (path.startsWith('/') ? path : `/${path}`) : ''
    return `${baseUrl}${normalizedPath}`
}

export default getApiUrl
