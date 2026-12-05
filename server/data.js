export const tcgOptions = ['One Piece', 'Magic', 'Pokemon', 'Gundam']

export const initialInventory = [
  {
    id: 1,
    name: 'Luffy Starter Deck',
    tcg: 'One Piece',
    category: 'Sellado',
    price: 349,
    stock: 18,
    rarity: 'Rare',
    edition: '2026',
  },
  {
    id: 2,
    name: 'Zoro Premium Box',
    tcg: 'One Piece',
    category: 'Sellado',
    price: 599,
    stock: 12,
    rarity: 'Epic',
    edition: 'Collector',
  },
  {
    id: 3,
    name: 'Kaido Card',
    tcg: 'One Piece',
    category: 'Carta',
    price: 89,
    stock: 26,
    rarity: 'Ultra',
    edition: 'Singles',
  },
  {
    id: 4,
    name: 'Black Lotus',
    tcg: 'Magic',
    category: 'Carta',
    price: 260,
    stock: 9,
    rarity: 'Legendary',
    edition: 'Vintage',
  },
  {
    id: 5,
    name: 'Commander Deck',
    tcg: 'Magic',
    category: 'Sellado',
    price: 420,
    stock: 15,
    rarity: 'Epic',
    edition: 'Commander',
  },
  {
    id: 6,
    name: 'Charizard VMAX',
    tcg: 'Pokemon',
    category: 'Carta',
    price: 120,
    stock: 22,
    rarity: 'Ultra',
    edition: 'Singles',
  },
  {
    id: 7,
    name: 'Elite Trainer Box',
    tcg: 'Pokemon',
    category: 'Sellado',
    price: 510,
    stock: 10,
    rarity: 'Rare',
    edition: 'ETB',
  },
  {
    id: 8,
    name: 'RX-78-2 Gundam',
    tcg: 'Gundam',
    category: 'Carta',
    price: 74,
    stock: 31,
    rarity: 'Rare',
    edition: 'Singles',
  },
  {
    id: 9,
    name: 'Build Strike Box',
    tcg: 'Gundam',
    category: 'Sellado',
    price: 470,
    stock: 11,
    rarity: 'Epic',
    edition: 'Boost',
  },
]

export const initialSales = [
  { id: 1, name: 'Charizard VMAX', quantity: 2, total: 240, tcg: 'Pokemon' },
  { id: 2, name: 'Commander Deck', quantity: 1, total: 420, tcg: 'Magic' },
]

export function getCatalogData() {
  return {
    tcgOptions,
    inventory: structuredClone(initialInventory),
    sales: structuredClone(initialSales),
  }
}
