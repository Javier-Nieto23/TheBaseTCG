import Tesseract from 'tesseract.js'

const scoreTitleCandidate = (line = '') => {
    const text = String(line || '').trim()
    if (!text) return 0

    const letters = text.replace(/[^a-zA-Z]/g, '')
    const wordCount = text.split(/\s+/).filter(Boolean).length

    let score = 0
    if (text.length >= 4 && text.length <= 60) score += 20
    if (letters.length >= 4) score += 18
    if (wordCount >= 1 && wordCount <= 4) score += 12
    if (/[A-Z]/.test(text) && /[a-z]/.test(text)) score += 10
    if (/^[A-Za-z][A-Za-z0-9'’\- ]+$/.test(text)) score += 8
    if (/^\d+\s/.test(text)) score -= 20

    return score
}

const normalizeScanText = (rawText = '') => {
    const cleaned = String(rawText || '')
        .replace(/\r/g, '\n')
        .replace(/\s{2,}/g, ' ')
        .replace(/[|]+/g, ' ')
        .trim()

    if (!cleaned) return ''

    const lines = cleaned
        .split(/\n+/)
        .map((line) => line.trim())
        .filter((line) => line.length > 2)
        .map((line) => line.replace(/[^a-zA-Z0-9\s\-:()'/,.]/g, ' ').trim())
        .filter((line) => line.length > 2)

    if (lines.length === 0) return ''

    const ranked = lines
        .map((line) => ({
            text: line,
            score: scoreTitleCandidate(line),
        }))
        .sort((a, b) => b.score - a.score)

    return ranked[0]?.text || lines[0]
}

export class CardScanner {
    constructor() {
        this.stream = null
        this.videoRef = null
    }

    logDiagnostics(label, extra = {}) {
        const info = {
            label,
            hostname: window.location.hostname,
            protocol: window.location.protocol,
            isSecureContext: window.isSecureContext,
            isLocalHost: ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname),
            userAgent: navigator.userAgent,
            hasMediaDevices: Boolean(navigator.mediaDevices),
            hasGetUserMedia: Boolean(navigator.mediaDevices?.getUserMedia),
            ...extra,
        }

        console.group(`[CAMERA-DEBUG] ${label}`)
        console.log(info)
        console.groupEnd()
    }

    async openCamera(videoElement) {
        if (!videoElement) {
            throw new Error('No se pudo encontrar el elemento de cámara.')
        }

        const isLocalHost = ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname)
        const diagnostics = {
            hostname: window.location.hostname,
            protocol: window.location.protocol,
            isSecureContext: window.isSecureContext,
            isLocalHost,
            userAgent: navigator.userAgent,
            hasMediaDevices: Boolean(navigator.mediaDevices),
            hasGetUserMedia: Boolean(navigator.mediaDevices?.getUserMedia),
        }

        this.logDiagnostics('openCamera:start', diagnostics)

        if (!window.isSecureContext && !isLocalHost) {
            this.logDiagnostics('openCamera:block-secure-context', {
                reason: 'Origin is not secure and not localhost.',
                ...diagnostics,
            })
            throw new Error('Para abrir la cámara desde Android, usa una conexión segura o localhost. En el móvil prueba con la IP local del equipo o un dominio HTTPS.')
        }

        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            this.logDiagnostics('openCamera:block-media-api', {
                reason: 'getUserMedia is unavailable.',
                ...diagnostics,
            })
            throw new Error('Este navegador no permite acceder a la cámara.')
        }

        this.videoRef = videoElement

        try {
            this.stream = await navigator.mediaDevices.getUserMedia({
                video: {
                    facingMode: { ideal: 'environment' },
                    width: { ideal: 1280 },
                    height: { ideal: 720 },
                },
                audio: false,
            })

            this.logDiagnostics('openCamera:success', {
                ...diagnostics,
                streamActive: Boolean(this.stream),
                streamTracks: this.stream?.getTracks().map((track) => ({
                    kind: track.kind,
                    label: track.label,
                    readyState: track.readyState,
                })) ?? [],
            })
        } catch (error) {
            this.logDiagnostics('openCamera:error', {
                ...diagnostics,
                errorName: error?.name,
                errorMessage: error?.message,
                errorStack: error?.stack,
            })
            throw error
        }

        videoElement.srcObject = this.stream
        videoElement.muted = true
        videoElement.playsInline = true
        videoElement.setAttribute('playsinline', 'true')
        videoElement.autoplay = true

        await videoElement.play().catch(() => undefined)
        return this.stream
    }

    captureSnapshot() {
        if (!this.videoRef) {
            throw new Error('Primero abre la cámara para escanear la carta.')
        }

        const width = this.videoRef.videoWidth || 1280
        const height = this.videoRef.videoHeight || 720
        const canvas = document.createElement('canvas')
        const context = canvas.getContext('2d')

        canvas.width = width
        canvas.height = height
        context.drawImage(this.videoRef, 0, 0, width, height)

        return canvas
    }

    async captureText() {
        const snapshotCanvas = this.captureSnapshot()
        const width = snapshotCanvas.width
        const height = snapshotCanvas.height

        const recognizeCanvas = async (canvas, options = {}) => {
            const { data } = await Tesseract.recognize(canvas, 'eng', {
                logger: () => undefined,
                psm: 6,
                ...options,
            })

            return normalizeScanText(data.text || '')
        }

        const cropCanvas = document.createElement('canvas')
        const cropContext = cropCanvas.getContext('2d')
        const cropWidth = Math.max(320, Math.floor(width * 0.8))
        const cropHeight = Math.max(180, Math.floor(height * 0.32))
        const cropX = Math.floor((width - cropWidth) / 2)
        const cropY = 0

        cropCanvas.width = cropWidth
        cropCanvas.height = cropHeight
        cropContext.drawImage(snapshotCanvas, cropX, cropY, cropWidth, cropHeight, 0, 0, cropWidth, cropHeight)

        const topText = await recognizeCanvas(cropCanvas, { psm: 7 })
        if (topText) {
            return topText
        }

        const fullText = await recognizeCanvas(snapshotCanvas)
        if (fullText) {
            return fullText
        }

        throw new Error('No se pudo leer la carta. Intenta acercar la cámara y enfocar mejor.')
    }

    stop() {
        if (this.stream) {
            this.stream.getTracks().forEach((track) => track.stop())
            this.stream = null
        }

        if (this.videoRef) {
            this.videoRef.srcObject = null
            this.videoRef = null
        }
    }
}

export default CardScanner
