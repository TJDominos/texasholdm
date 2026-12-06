# Royal Hold'em — Run Locally

**Prerequisites:** Node.js 20+

## Development Mode (Recommended)

1. Install dependencies:
   `npm install`
2. Start the full-stack server (Express Room Host + WebSocket + Vite):
   `npm run dev`
3. Open `http://localhost:3000` in your browser.

> **Important:**
> - Always start with `npm run dev` (not bare `npx vite`), because gameplay requires the authoritative Room Host API (`/api/match`, `/ws/room/:roomId`) served by `server.ts`.
> - Do **not** put an empty `VITE_RANDSEED_GAME_ID=` in `.env` or `.env.local` (leave it commented out for local play).

## Production Build Locally

1. Build client and server bundles:
   `npm run build`
2. Start the production server:
   `npm start`
3. Open `http://localhost:3000` (or set `APP_PORT=3001` / `--port 3001` if port 3000 is occupied).
