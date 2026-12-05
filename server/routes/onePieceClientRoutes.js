import { Router } from 'express'
import clientOnePieceService from '../services/clientOnePieceService.js'

export default function createOnePieceClientRoutes(pool) {
    const router = Router()

    router.get('/cards', async (req, res) => {
        try {
            const query = String(req.query?.query || '').trim()
            const cards = pool
                ? await clientOnePieceService.fetchCatalogCardsFromDb(pool, query)
                : await clientOnePieceService.fetchCardsFromApi(query)
            return res.json({ cards })
        } catch (error) {
            return res.status(502).json({ cards: [], error: error.message })
        }
    })

    router.get('/cards/all', async (req, res) => {
        try {
            const cards = pool
                ? await clientOnePieceService.fetchCatalogCardsFromDb(pool)
                : await clientOnePieceService.fetchAllCardsFromApi()
            return res.json({ cards })
        } catch (error) {
            return res.status(502).json({ cards: [], error: error.message })
        }
    })

    router.get('/cards/index', async (req, res) => {
        try {
            const cards = await clientOnePieceService.fetchCardsIndexFromApi()
            return res.json({ cards })
        } catch (error) {
            return res.status(502).json({ cards: [], error: error.message })
        }
    })

    router.get('/cards/:id', async (req, res) => {
        try {
            const card = await clientOnePieceService.fetchCardByIdFromApi(req.params.id)
            return res.json(card)
        } catch (error) {
            return res.status(502).json({ error: error.message })
        }
    })

    router.get('/cards/:id/price-history', async (req, res) => {
        try {
            const history = await clientOnePieceService.fetchCardPriceHistoryFromApi(req.params.id)
            return res.json({ history })
        } catch (error) {
            return res.status(502).json({ history: [], error: error.message })
        }
    })

    router.get('/sets', async (req, res) => {
        try {
            const sets = await clientOnePieceService.fetchSetsFromApi()
            return res.json({ sets })
        } catch (error) {
            return res.status(502).json({ sets: [], error: error.message })
        }
    })

    router.get('/allSetCards', async (req, res) => {
        try {
            const cards = await clientOnePieceService.fetchAllSetCardsFromApi()
            return res.json({ cards })
        } catch (error) {
            return res.status(502).json({ cards: [], error: error.message })
        }
    })

    router.get('/set-cards', async (req, res) => {
        try {
            const cards = await clientOnePieceService.fetchAllSetCardsFromApi()
            return res.json({ cards })
        } catch (error) {
            return res.status(502).json({ cards: [], error: error.message })
        }
    })

    router.get('/promos', async (req, res) => {
        try {
            const cards = await clientOnePieceService.fetchPromoCardsFromApi()
            return res.json({ cards })
        } catch (error) {
            return res.status(502).json({ cards: [], error: error.message })
        }
    })

    router.get('/sets/:id/cards', async (req, res) => {
        try {
            const cards = await clientOnePieceService.fetchSetCardsFromApi(req.params.id)
            return res.json({ cards })
        } catch (error) {
            return res.status(502).json({ cards: [], error: error.message })
        }
    })

    router.get('/images/:card_id', async (req, res) => {
        try {
            const image = await clientOnePieceService.fetchImageFromApi(req.params.card_id)
            return res.json({ image })
        } catch (error) {
            return res.status(502).json({ image: null, error: error.message })
        }
    })

    router.get('/sync', async (req, res) => {
        try {
            const syncedCards = await clientOnePieceService.syncAllOpCards(pool)
            return res.json({ ok: true, synced: syncedCards.length })
        } catch (error) {
            return res.status(502).json({ ok: false, error: error.message })
        }
    })

    router.get('/inventory', async (req, res) => {
        try {
            const rows = await clientOnePieceService.listOnePieceInventory(pool)
            return res.json({ items: rows })
        } catch (error) {
            return res.status(502).json({ items: [], error: error.message })
        }
    })

    router.post('/inventory', async (req, res) => {
        try {
            const payload = req.body || {}
            const item = await clientOnePieceService.upsertOnePieceInventoryItem(pool, payload)
            return res.status(201).json({ item })
        } catch (error) {
            return res.status(502).json({ error: error.message })
        }
    })

    return router
}
