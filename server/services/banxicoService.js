const BANXICO_TOKEN = process.env.BANXICO_TOKEN || '5b08a158109aa225b90f65c0e562dbae2284c4790fa78ad6b2b0c2dab380a47b'
const DEFAULT_USD_TO_MXN_RATE = 18.5

class CurrencyConverter {
    convert(amount, fromCurrency = 'USD', toCurrency = 'MXN') {
        throw new Error('CurrencyConverter.convert must be implemented by a subclass.')
    }
}

class BanxicoCurrencyConverter extends CurrencyConverter {
    constructor({ token = BANXICO_TOKEN, fallbackRate = DEFAULT_USD_TO_MXN_RATE } = {}) {
        super()
        this.token = token
        this.fallbackRate = Number(fallbackRate) || DEFAULT_USD_TO_MXN_RATE
        this.cachedRate = null
        this.cacheExpiresAt = 0
    }

    static normalizeCurrency(currency) {
        return String(currency || 'USD').trim().toUpperCase()
    }

    static parseNumericValue(value) {
        if (value === null || value === undefined || value === '') {
            return null
        }

        if (typeof value === 'number' && Number.isFinite(value)) {
            return value
        }

        const normalized = String(value).replace(/[$,%\s]/g, '').replace(',', '.')
        const parsed = Number(normalized)
        return Number.isFinite(parsed) ? parsed : null
    }

    static extractRateFromObject(value) {
        if (!value || typeof value !== 'object') {
            return null
        }

        const candidates = [
            value.dato,
            value.valor,
            value.value,
            value.rate,
            value.tipoCambio,
            value.tipo_cambio,
            value.serie,
            value.usd,
            value.mxn,
            value.exchangeRate,
            value.exchange_rate,
        ]

        for (const candidate of candidates) {
            const parsed = BanxicoCurrencyConverter.parseNumericValue(candidate)
            if (parsed !== null && parsed > 0) {
                return parsed
            }
        }

        for (const nestedValue of Object.values(value)) {
            if (typeof nestedValue === 'object' && nestedValue !== null) {
                const nestedRate = BanxicoCurrencyConverter.extractRateFromObject(nestedValue)
                if (nestedRate !== null) {
                    return nestedRate
                }
            }
        }

        return null
    }

    async fetchLatestRate() {
        const now = Date.now()

        if (this.cachedRate && now < this.cacheExpiresAt) {
            return this.cachedRate
        }

        const endpoints = [
            {
                name: 'Banxico REST series',
                url: 'https://www.banxico.org.mx/SieRESTApi/SieAPIRest/V1/series/SF43718/datos/2024-01-01/2030-12-31',
                headers: { 'Bmx-Token': this.token, Accept: 'application/json' },
            },
            {
                name: 'Banxico REST series older path',
                url: 'https://www.banxico.org.mx/SieAPIRest/service/v1/series/SF43718/datos/2024-01-01/2030-12-31',
                headers: { 'Bmx-Token': this.token, Accept: 'application/json' },
            },
            {
                name: 'Banxico SOAP endpoint',
                url: 'http://www.banxico.org.mx/DgieWSWeb/DgieWS',
                headers: { 'Content-Type': 'text/xml; charset=utf-8', Accept: 'text/xml' },
            },
        ]

        for (const endpoint of endpoints) {
            try {
                const response = await fetch(endpoint.url, {
                    method: endpoint.name.includes('SOAP') ? 'POST' : 'GET',
                    headers: endpoint.headers,
                    body: endpoint.name.includes('SOAP')
                        ? `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <tiposDeCambioBanxico xmlns="http://www.banxico.org.mx/DgieWSWeb/">
      <token>${this.token}</token>
    </tiposDeCambioBanxico>
  </soap:Body>
</soap:Envelope>`
                        : undefined,
                })

                if (!response.ok) {
                    continue
                }

                const text = await response.text()
                const jsonCandidate = BanxicoCurrencyConverter.tryParseJson(text)
                if (jsonCandidate) {
                    const rate = BanxicoCurrencyConverter.extractRateFromObject(jsonCandidate)
                    if (rate) {
                        this.cachedRate = rate
                        this.cacheExpiresAt = Date.now() + 60 * 60 * 1000
                        return rate
                    }
                }

                const soapRate = BanxicoCurrencyConverter.extractRateFromSoapText(text)
                if (soapRate) {
                    this.cachedRate = soapRate
                    this.cacheExpiresAt = Date.now() + 60 * 60 * 1000
                    return soapRate
                }
            } catch (error) {
                continue
            }
        }

        this.cachedRate = this.fallbackRate
        this.cacheExpiresAt = Date.now() + 60 * 60 * 1000
        return this.fallbackRate
    }

    static tryParseJson(text) {
        if (!text || typeof text !== 'string') {
            return null
        }

        const trimmed = text.trim()
        if (!trimmed || trimmed.startsWith('<')) {
            return null
        }

        try {
            return JSON.parse(trimmed)
        } catch (error) {
            return null
        }
    }

    static extractRateFromSoapText(xmlText) {
        if (!xmlText || typeof xmlText !== 'string') {
            return null
        }

        const matches = [
            /<valor[^>]*>([^<]+)<\/valor>/i,
            /<dato[^>]*>([^<]+)<\/dato>/i,
            /<tipoCambio[^>]*>([^<]+)<\/tipoCambio>/i,
            /<rate[^>]*>([^<]+)<\/rate>/i,
            /<tipo_cambio[^>]*>([^<]+)<\/tipo_cambio>/i,
        ]

        for (const pattern of matches) {
            const match = xmlText.match(pattern)
            if (match && match[1]) {
                const parsed = BanxicoCurrencyConverter.parseNumericValue(match[1])
                if (parsed !== null && parsed > 0) {
                    return parsed
                }
            }
        }

        return null
    }

    async getRate() {
        return this.fetchLatestRate()
    }

    async convert(amount, fromCurrency = 'USD', toCurrency = 'MXN') {
        const numericAmount = Number(amount || 0)
        const source = BanxicoCurrencyConverter.normalizeCurrency(fromCurrency)
        const target = BanxicoCurrencyConverter.normalizeCurrency(toCurrency)

        if (!Number.isFinite(numericAmount)) {
            return 0
        }

        if (source === target) {
            return Number(numericAmount.toFixed(2))
        }

        const rate = await this.getRate()

        if (source === 'USD' && target === 'MXN') {
            return Number((numericAmount * rate).toFixed(2))
        }

        if (source === 'MXN' && target === 'USD') {
            return Number((numericAmount / rate).toFixed(2))
        }

        return Number(numericAmount.toFixed(2))
    }
}

const banxicoCurrencyConverter = new BanxicoCurrencyConverter()

export { CurrencyConverter, BanxicoCurrencyConverter }
export default banxicoCurrencyConverter
