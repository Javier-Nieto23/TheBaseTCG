import pg from 'pg'
import 'dotenv/config'
import clientOnePieceService from '../services/clientOnePieceService.js'

const { Pool } = pg
const pool = new Pool({ connectionString: process.env.DATABASE_URL })

const run = async () => {
  console.log('[REAL-OP-SYNC] Iniciando sincronización real de One Piece con OPTCGAPI...')

  const cards = await clientOnePieceService.fetchAllCardsFromApi()
  console.log(`[REAL-OP-SYNC] Cartas recibidas desde API real: ${cards.length}`)

  if (!cards.length) {
    console.warn('[REAL-OP-SYNC] La API real devolvió vació. Verifica la conectividad o el sitio.')
    await pool.end()
    return
  }

  const synced = await clientOnePieceService.syncAllOpCards(pool)
  console.log(`[REAL-OP-SYNC] Insert/update completado: ${synced.length} cartas en op_cards`)
  const count = await pool.query('SELECT COUNT(*) AS total FROM op_cards')
  console.log(`[REAL-OP-SYNC] Total actual en op_cards: ${count.rows[0].total}`)
  await pool.end()
}

run().catch((error) => {
  console.error('[REAL-OP-SYNC] Error:', error)
  process.exit(1)
})
