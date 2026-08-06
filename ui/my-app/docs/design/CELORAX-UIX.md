# CELORAX UIX — Nav & packaging system

Companion to [`../02-brand-identity.md`](../02-brand-identity.md). Tokens live in `app/globals.css`. Site map: [`SITE-MAP.md`](./SITE-MAP.md). Wireframes: [`NAV-WIREFRAMES.md`](./NAV-WIREFRAMES.md).

**Tagline:** BUILD BEYOND LIMITS  
**Surface:** Dark terminal exchange chrome — not purple SaaS, not cream brochure.

---

## 1. Brand tokens (nav chrome)

| Role | Token / value |
|------|----------------|
| Canvas | `--background` `#09090b` |
| Mega panel | `#1c1c1e` / raised `#161618` |
| Primary accent | `--brand-500` `#04ac79` — CTA fill, active icon wells |
| CTA text on brand | `#09090b` |
| Muted labels | zinc-400/500 |
| Hairline | `border-white/10`, `border-border-subtle` |
| Type (nav) | 13px medium tracking-wide primary; Kalameh / Oxanium for wordmark via `Logo` |
| Density | `h-14` bar; compact hit targets `px-3.5 py-2` |

**Anti-patterns:** purple gradients, glow spam, pill clusters, emoji nav, inset “hero cards” inside the bar, more than ~5 primary mega triggers.

---

## 2. Product packaging rules

1. **One job per mega** — Trade = desk entry; Earn = yield products; AI = intelligence + automation; Copy = social; More = content/company.
2. **Wallet is utility** — never a sixth primary mega; balance badge lives in the right cluster.
3. **Deep vs primary** — pair pages (`/spot/[symbol]`), wallet charge flows, payment callbacks stay out of nav.
4. **Scanner under Trade** — also deep-linked from AI for discoverability.
5. **Brand first** — logo + wordmark lead the bar; mega labels stay secondary.

---

## 3. Nav principles

| Principle | Application |
|-----------|-------------|
| Exchange hierarchy | 5 megas max on desktop primary |
| Predictable open | Hover intent + click toggle; peer megas close via `celorax:mega-open` |
| Active state | Soft `bg-white/[0.08]`; brand only on icons / CTAs inside panels |
| RTL-safe | Logical `ms`/`me`/`start`/`end`; no hard-coded left/right for layout |
| Motion restraint | 150–220ms ease; no bounce spam |
| Mobile parity | Same IA as accordion groups in a sheet, not a second sitemap |

---

## 4. Motion language (Framer Motion)

| Interaction | Motion |
|-------------|--------|
| Mega open | Opacity 0→1, y −6→0, 180ms `easeOut` |
| Mega close | Opacity 1→0, y 0→−4, 140ms |
| Chevron | Rotate 0↔180 with open |
| Underline / active | Color + bg only (no scale) |
| Mobile sheet | Overlay fade; panel `y −8→0` + opacity, 200ms |
| Mobile accordion | Height auto via `AnimatePresence` |

Easing: `[0.22, 1, 0.36, 1]` (soft exchange ease). Respect `prefers-reduced-motion` (Framer default / reduced → opacity only).

---

## 5. Component map

| File | Role |
|------|------|
| `components/nav/nav.config.ts` | IA + builders |
| `components/nav/SiteNavbar.tsx` | Shell bar + right cluster |
| `components/nav/DesktopMega.tsx` | Portal mega + motion |
| `components/nav/MegaPanel.tsx` | Markets board / copy podium / promo panes |
| `components/nav/MobileNavSheet.tsx` | Drawer + accordion |
| `components/Navbar.tsx` | Re-export for layout imports |

---

## 6. Quality bar

- Primary bar must not feel like a dashboard of 12+ links.
- First paint: logo (brand), ≤5 megas, right utilities.
- Markets mega keeps the live board — do not replace with static cards only.
- Auth CTAs: muted Sign in + brand Get started.
