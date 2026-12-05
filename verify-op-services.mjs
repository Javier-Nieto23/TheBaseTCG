import svc from './server/services/clientOnePieceService.js';
import adminSvc from './server/services/onePieceService.js';

console.log('client keys', Object.keys(svc));
console.log('admin keys', Object.keys(adminSvc));
console.log('client resolve', typeof svc.resolveClientOnePieceInventory);
console.log('admin fetch', typeof adminSvc.fetchOnePieceCards);
