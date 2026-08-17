# AutoTrade

Automated crypto trading platform with real-time market analysis, Heikin-Ashi signal detection, quantitative indicators, and AI-powered trade insights.

## Architecture

```
auto-trade/
├── back/project-name/   NestJS 11 API (TypeScript, PostgreSQL, Redis, Socket.IO)
├── ui/my-app/           Next.js 16 frontend (React 19, Tailwind CSS v4)
├── cdn/                 Static assets (fonts, TradingView charting library)
└── docker/              Infrastructure (PostgreSQL 16, Redis 7, Nginx)
```

## Tech Stack

| Layer       | Technology                                                     |
| ----------- | -------------------------------------------------------------- |
| Backend     | NestJS 11, TypeORM, PostgreSQL 16, Redis 7, Socket.IO, Swagger |
| Frontend    | Next.js 16, React 19, Tailwind CSS v4, Socket.IO Client        |
| Auth        | Passport + JWT                                                |
| Exchange    | LBank API integration                                         |
| AI          | OpenRouter (quant analysis, departure scoring)                 |
| Scheduling  | @nestjs/schedule (1m / 5m / 30m signal cron jobs)              |
| Infrastructure | Docker Compose (Postgres, Redis, Nginx)                     |

## Prerequisites

- Node.js >= 18
- Docker & Docker Compose
- npm

## Getting Started

### 1. Start infrastructure

```bash
cd docker
cp .env.example .env   # edit with your credentials
docker compose up -d
```

### 2. Backend

```bash
cd back/project-name
cp .env.example .env   # fill in DB, Redis, LBank, JWT secrets
npm install
npm run start:dev
```

API runs on `http://localhost:5000`. Swagger docs at `http://localhost:5000/api`.

### 3. Frontend

```bash
cd ui/my-app
cp .env.example .env.local   # set API_URL, WS_URL, etc.
npm install
npm run dev
```

UI runs on `http://localhost:3000`.

## Key Features

- **Signal Detection** — Heikin-Ashi color change detection across 1m, 5m, 30m timeframes
- **Quant Analysis** — RSI, MACD, ATR, EMA, Ichimoku, volume, market structure
- **Departure Scoring** — Composite score (0-100) combining momentum, impulse, trend alignment, liquidity, volatility, continuation, reversal, and risk
- **Signal Forecast** — Real-time countdown to candle close with predicted direction per timeframe
- **Auto Trading** — Automated signal execution with stop-loss and take-profit management
- **Betting System** — Users can place directional bets on upcoming signals
- **AI Chat** — Integrated AI assistant for trade analysis
- **Real-time Updates** — Socket.IO for live alarms, confirmed signals, and bet events
- **Admin Panel** — User management, signal history, profit tracking

## Project Structure

### Backend (`back/project-name/src/`)

| Module        | Description                              |
| ------------- | ---------------------------------------- |
| `auth/`       | JWT authentication & guards              |
| `user/`       | User CRUD and profile management         |
| `account/`    | Wallet accounts, transactions, balances  |
| `wallet/`     | HD wallet generation (BTC, TRON)         |
| `lbank/`      | LBank exchange API + market WebSocket    |
| `autotrade/`  | Signal generation, cron jobs, bet engine |
| `quant/`      | Quantitative snapshot & analysis         |
| `ai/`         | OpenRouter AI analysis integration       |
| `redis/`      | Redis caching & profit sequence storage  |
| `position/`   | Position tracking                        |

### Frontend (`ui/my-app/`)

| Path               | Description                           |
| ------------------ | ------------------------------------- |
| `app/(site)/`      | Main trading terminal page            |
| `app/adminpanel/`  | Admin dashboard                       |
| `components/`      | Reusable UI (charts, panels, sidebar) |
| `lib/`             | API clients, hooks, utilities         |

## API Endpoints

Key routes (all prefixed with the base URL):

- `GET /quant/snapshot?symbol=btc_usdt&resolution=5` — Live quant snapshot
- `GET /quant/analysis` — Full analysis with AI scoring
- `GET /autotrade-signals/active` — Active trading signals
- `GET /autotrade-signals/active/:resolution` — Active signal by timeframe
- WebSocket events: `signal-alarm`, `signal-confirmed`, `bet-opened`

## Nginx Routing (production)

| Domain              | Upstream          |
| ------------------- | ----------------- |
| `celorax.com`       | UI container `:3000` |
| `/api/*`            | API container `:5000` |

Dev and production are separate. This machine stays the working server; tagged releases deploy to a dedicated production host. See [docs/DEPLOY.md](docs/DEPLOY.md).

## License

Private — All rights reserved.
