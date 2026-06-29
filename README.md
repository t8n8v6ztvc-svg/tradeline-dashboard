# Tradeline Dashboard

## Setup (local development)

1. Install dependencies:
   ```
   npm install
   ```

2. Run the dev server:
   ```
   npm run dev
   ```

3. Open the URL it prints (usually http://localhost:5173)

## Deploying to Railway (for presenting from any machine)

This is a Vite/React app, which needs to be **built** into static files
and then **served** in production — different from the local dev server.

1. **Test the production build locally first**, before trusting it for a
   live pitch:
   ```
   npm install
   npm run build
   npm run start
   ```
   Then open the URL it prints (usually http://localhost:4173) and click
   through the whole app — confirm everything still works in this built
   form, not just in `npm run dev` mode.

2. **Push this folder to a new GitHub repo** (keep it private — see the
   security note below):
   ```
   git init
   git add .
   git commit -m "Initial dashboard"
   git branch -M main
   git remote add origin <your-repo-url>
   git push -u origin main
   ```

3. **In Railway**, create a new project → **Deploy from GitHub repo** →
   select this repo. Railway will read `railway.json` and automatically
   run `npm install && npm run build` to build it, then `npm run start`
   to serve it — no manual configuration needed.

4. **Generate a public domain** (Settings → Networking → Generate Domain
   if one isn't already shown).

5. **Test the live URL** on a different device/browser than the one you
   built this on, to confirm it actually works independent of your
   original machine — that's the whole point of deploying it.

## Security note

Keep the GitHub repo for this **private**. It doesn't contain secrets
(the backend URL is just a public API endpoint, not a credential), but
there's no reason to make your UI/business logic publicly browsable.

## Notes
- Built with React + Vite
- Icons from lucide-react
- Theme toggle (dark/light) is built into the sidebar
- All 7 pages are built: Dashboard, Trade Journal, Calendar, Stats,
  Alerts/Scanner, News, Watchlist/Settings
- Covers all 3 asset classes (Stocks, Options, Futures) with separate,
  correct P&L math per type
- Live stock prices and live news pulled from the tradeline-backend
  Railway service — make sure that's deployed and running, since this
  dashboard depends on it for real data
- Trade Journal entries use live TradingView chart embeds (requires
  internet access to load)
- Alert signal "reasons" are derived from each signal's actual numbers,
  not hardcoded — guaranteed to stay direction-consistent with the
  BUY/SELL call
- Logged trades persist in the browser's localStorage — this is
  per-device storage, not a shared database, so trades logged on one
  browser won't appear on another

