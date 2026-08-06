# CELORAX Site Map (Phase 0 — confirmed)

Source of truth: `app/(site)/**/page.tsx`. Nav IA packaged for exchange-grade hierarchy.

## Module packaging

| Module | Primary routes | Nav treatment |
|--------|----------------|---------------|
| **Home** | `/` | Logo → home |
| **Trade** | `/spot`, `/futures`, `/practice`, `/market`, `/market-scanner`, `/funding` | Mega (markets board) |
| **Earn** | `/staking`, `/portfolios`, `/bonuses` | Mega |
| **AI Suite** | `/intelligence/*`, `/marketplace`, `/dashboard/*`, `/history` | Mega |
| **Copy** | `/copy-trade`, `/copy-trade/history`, `/copy-trade/become` | Mega |
| **Wallet** | `/wallet/*`, `/withdraw` | Right utility (not primary bar) |
| **Content / More** | `/news`, `/blog`, `/about`, `/developers`, `/partners`, `/faq` | Mega “More” |
| **Auth** | `/login`, `/register`, `/verify`, `/forgot-password`, `/profile` | Auth CTAs / UserMenu |

## Confirmed Nav IA

- **Trade** → Spot, Futures, Practice, Markets, Scanner, Funding (+ live markets board)
- **Earn** → Staking, Portfolios, Bonuses
- **AI** → Intelligence, Strategy Lab (`/intelligence/quant`), Marketplace, Autotrade, Scanner
- **Copy** → Follow, Become lead, History (+ leaderboard panel)
- **Wallet** → right cluster only (`WalletBalanceBadge`)
- **More** → News, Blog, About, Developers, Partners, FAQ

Right cluster: Search · Lang · Notifications · Orders · Balance · User / Auth.

## Placement notes

| Page | Module | Notes |
|------|--------|-------|
| `/market-scanner` | Trade (primary), AI (deep-link) | Scanner is a trading tool first |
| `/marketplace` | AI | Strategy marketplace |
| `/funding` | Trade | Prop / prize capital near futures desk |
| `/signals` | AI (orphan) | Not primary nav; reachable via Autotrade deep links |
| Payment callbacks | System | Never in nav |

## Density rule

Do **not** expose Spot + Futures + Funding + Staking + Portfolios + Intelligence + Scanner + Bonuses + News + Autotrade + Copy + Wallet + Company as flat top-level links. Group into the five megas above.
