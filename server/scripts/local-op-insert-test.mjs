import pg from 'pg'
import 'dotenv/config'

const { Pool } = pg
const pool = new Pool({ connectionString: process.env.DATABASE_URL })

const cards = [
  {
    tcg: 'OP',
    external_id: 'LOCAL-OP-TEST-001',
    name: 'Local OP Test 001',
    set_id: 'OP-01',
    rarity: 'Rare',
    category: 'Leader',
    card_image_id: 'IMG-001',
    card_image_url: 'https://example.com/img-001.jpg',
    market_price: 12.5,
  },
  {
    tcg: 'OP',
    external_id: 'LOCAL-OP-TEST-002',
    name: 'Local OP Test 002',
    set_id: 'OP-01',
    rarity: 'Super Rare',
    category: 'Character',
    card_image_id: 'IMG-002',
    card_image_url: 'https://example.com/img-002.jpg',
    market_price: 24.75,
  },
]

try {
  for (const card of cards) {
    const tcgResult = await pool.query(
      `
        INSERT INTO tcg_cards (
          tcg,
          external_id,
          name,
          set_id,
          rarity,
          category,
          card_image_id,
          card_image_url,
          market_price,
          updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CURRENT_TIMESTAMP)
        ON CONFLICT (tcg, external_id)
        DO UPDATE SET
          name = EXCLUDED.name,
          set_id = EXCLUDED.set_id,
          rarity = EXCLUDED.rarity,
          category = EXCLUDED.category,
          card_image_id = EXCLUDED.card_image_id,
          card_image_url = EXCLUDED.card_image_url,
          market_price = EXCLUDED.market_price,
          updated_at = CURRENT_TIMESTAMP
        RETURNING id
      `,
      [
        card.tcg,
        card.external_id,
        card.name,
        card.set_id,
        card.rarity,
        card.category,
        card.card_image_id,
        card.card_image_url,
        card.market_price,
      ],
    )

    const tcgCardId = tcgResult.rows[0].id

    await pool.query(
      `
        INSERT INTO op_cards (
          tcg_card_id,
          tcg,
          external_id,
          name,
          set_id,
          rarity,
          category,
          card_image_id,
          card_image_url,
          market_price,
          updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, CURRENT_TIMESTAMP)
        ON CONFLICT (tcg, external_id)
        DO UPDATE SET
          tcg_card_id = EXCLUDED.tcg_card_id,
          name = EXCLUDED.name,
          set_id = EXCLUDED.set_id,
          rarity = EXCLUDED.rarity,
          category = EXCLUDED.category,
          card_image_id = EXCLUDED.card_image_id,
          card_image_url = EXCLUDED.card_image_url,
          market_price = EXCLUDED.market_price,
          updated_at = CURRENT_TIMESTAMP
      `,
      [
        tcgCardId,
        card.tcg,
        card.external_id,
        card.name,
        card.set_id,
        card.rarity,
        card.category,
        card.card_image_id,
        card.card_image_url,
        card.market_price,
      ],
    )
  }

  const count = await pool.query('SELECT COUNT(*) AS total FROM op_cards')
  console.log(JSON.stringify({ inserted: Number(count.rows[0].total), sampleCards: cards.length }))
} finally {
  await pool.end()
}
