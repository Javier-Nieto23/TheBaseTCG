import svc from './server/services/clientOnePieceService.js'

const inventory = {
    id: 1,
    name: 'Yamato (079) (Alternate Art)',
    expansion: 'OP16',
    series: '079',
    rarity: 'Alt Art',
    card_code: 'OP16-079',
    quantity: 2,
}

const validCandidate = {
    name: 'Yamato (Alternate Art)',
    set_name: 'OP16',
    series: '079',
    rarity: 'Alt Art',
    card_code: 'OP16-079',
    card_rarity: 'Alt Art',
}

const wrongCandidate = {
    name: 'Zoro',
    set_name: 'OP16',
    series: '079',
    rarity: 'Alt Art',
    card_code: 'OP16-079',
}

console.log('valid score', svc.scoreClientOnePieceMatch(inventory, validCandidate))
console.log('wrong score', svc.scoreClientOnePieceMatch(inventory, wrongCandidate))

const rows = await svc.resolveClientOnePieceInventory([inventory])
console.log('resolved name', rows[0]?.name)
