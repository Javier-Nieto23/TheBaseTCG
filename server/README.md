# The Base TCG Backend

API REST para The Base TCG.

## Endpoints

### Health
GET /api/health

### Magic cards from Scryfall
GET /api/cards/magic?page=1&limit=12

### Inventory
GET /api/inventory

### Dashboard summary
GET /api/dashboard

### Register sale
POST /api/sales
Body:
{
  "productId": 1,
  "quantity": 2
}

## Environment variables
Create a .env file based on .env.example:

PORT=4000
CLIENT_URL=http://localhost:5173
DATABASE_URL=postgresql://user:password@host:5432/thebase_tcg

## Run
npm install
npm run dev
