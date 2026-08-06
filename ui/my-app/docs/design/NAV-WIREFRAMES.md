# CELORAX Nav wireframes

ASCII shells for desktop + mobile. No page redesign — chrome only. See [`CELORAX-UIX.md`](./CELORAX-UIX.md).

---

## Desktop — primary bar (h-14, full bleed)

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ [LOGO CELORAX]  Trade▾  Earn▾  AI▾  Copy▾  More▾     │ 🔍 Search  / │ Lang │ 🔔 │ 📋 │ $bal │ User │
└──────────────────────────────────────────────────────────────────────────────┘
```

- Left: brand lockup (wordmark ≥ sm)
- Center-left: five mega triggers only
- Right cluster order: Search · Lang · Notifications · Orders · Balance · User/Auth
- Wallet is **not** a primary link

---

## Desktop — Trade mega (markets panel)

```
┌─ Trade ──────────────────────────────────────────────────────────────┐
│  Spot          │  FUTURES BOARD                    [Markets →]       │
│  Futures  NEW  │  [search………………………………]                            │
│  Practice      │  [USDT] [USDC]                                      │
│  Markets       │  Hot · Forex · Crypto · Stocks · Metals · Oil       │
│  Scanner       │  ┌────┐ ┌────┐ ┌────┐ ┌────┐                       │
│  Funding       │  │pair│ │pair│ │pair│ │pair│  … live tiles         │
│                │  └────┘ └────┘ └────┘ └────┘                       │
└────────────────┴─────────────────────────────────────────────────────┘
```

Left column = IA links. Right = live overview board (existing MegaPanel markets).

---

## Desktop — Earn / AI / Copy / More megas

```
┌─ Earn ─────────────────────┬─ promo / secondary ─────┐
│  Staking                   │  short module pitch     │
│  Portfolios                │  + single brand CTA     │
│  Bonuses                   │                         │
└────────────────────────────┴─────────────────────────┘

┌─ AI ───────────────────────┬─ Autotrade promo ───────┐
│  Intelligence              │                         │
│  Strategy Lab              │                         │
│  Marketplace               │                         │
│  Autotrade                 │                         │
│  Scanner                   │                         │
└────────────────────────────┴─────────────────────────┘

┌─ Copy ─────────────────────┬─ Top-3 leaderboard ─────┐
│  Follow leaders            │   🥈   🥇   🥉          │
│  History                   │                         │
│  Become lead               │                         │
└────────────────────────────┴─────────────────────────┘

┌─ More ─────────────────────┬─ Company blurb ─────────┐
│  News · Blog · About       │  Become broker CTA      │
│  Developers · Partners · FAQ│                        │
└────────────────────────────┴─────────────────────────┘
```

Motion: panel fades/slides 6px; backdrop soft dim; peer mega closes on open.

---

## Mobile — bar + sheet

```
┌─────────────────────────────────────┐
│ [LOGO]              🔍  $  📋  🔔  ☰ │
└─────────────────────────────────────┘
          │ sheet from under bar
          ▼
┌─────────────────────────────────────┐
│ Trade                        ▾/▴    │
│   · Spot / Futures / …              │
│ Earn                         ▾      │
│ AI                           ▾      │
│ Copy                         ▾      │
│ More                         ▾      │
│─────────────────────────────────────│
│ [Lang]              Sign in | Start │
└─────────────────────────────────────┘
```

- Overlay dim behind sheet; Escape + route change closes
- Accordion groups mirror desktop IA
- No separate “Wallet” row — balance stays in bar badge

---

## States

| State | Visual |
|-------|--------|
| Idle trigger | muted text |
| Hover / open | `bg-white/[0.08]`, chevron rotated |
| Route active | same as open soft fill |
| Auth guest | Sign in (ghost) + Get started (brand-500) |
| Auth user | `UserMenu` avatar |
