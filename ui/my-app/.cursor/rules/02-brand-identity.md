# CELORAX Brand Identity & Design System

**Tagline:** BUILD BEYOND LIMITS  
**Product:** Crypto / multi-asset trading terminal (spot, futures, copy, funding, staking, bonuses)  
**Source of tokens:** `auto-trade/ui/my-app/app/globals.css`  
**UI rule companion:** `uiux-expert.mdc`

Never invent random colors, fonts, radii, or shadows. Use this document + CSS variables.

---

## 1. Brand Personality

| Trait | Meaning in UI |
| --- | --- |
| Precise | Tabular numbers, clear hierarchy, tight trading chrome |
| Premium | Quiet glow, glass panels, restrained motion |
| Trustworthy | High contrast, consistent semantics (profit/loss) |
| Global | RTL-first: IRANSansX body + Kalameh display; LTR Latin Oxanium |
| Terminal | Near-black zinc surfaces, not purple SaaS gradients |

**Avoid:** purple-on-white themes, cream/terracotta brochure looks, broadsheet newspaper layouts, emoji clutter, multi-layer neon glow spam, `rounded-full` pill clusters for everything.

---

## 2. Color System

### 2.1 Brand green (primary)

| Token | Hex | Use |
| --- | --- | --- |
| `--brand-50` | `#e8faf3` | Rare tint washes |
| `--brand-100` | `#c5f2e0` | Soft fills |
| `--brand-200` | `#8ee4c4` | Charts / soft lines |
| `--brand-300` | `#4dcea3` | Profit text soft / highlights |
| `--brand-400` | `#1dbf8e` | Hover text, icons on dark |
| `--brand-500` | `#04ac79` | **Primary CTA**, key accents |
| `--brand-600` | `#038f65` | Pressed / dark emphasis |
| `--brand-700` | `#027352` | Deep accents |
| `--brand-800` | `#025a41` | Rare |
| `--brand-900` | `#014530` | Rare |

**CTA text on brand fill:** `#09090b` (never white on brand-500).

Tailwind: `bg-brand-500`, `text-brand-400`, `hover:bg-brand-400`, `border-brand-500/40`, `bg-brand-500/10`.

### 2.2 Ice cyan (secondary accent)

| Token | Hex | Use |
| --- | --- | --- |
| `--accent-400` | `#7dd3fc` | Soft ice highlights |
| `--accent-500` | `#38bdf8` | Secondary accent, info |
| `--accent-600` | `#0ea5e9` | Stronger ice |

Use sparingly — support chrome, hairline rules (`gold-rule`), not primary CTAs.

### 2.3 Market semantics

| Role | Tokens | Hex |
| --- | --- | --- |
| Profit / long / up | `--profit-400/500/600` | `#4dcea3` / `#04ac79` / `#038f65` |
| Loss / short / down | `--loss-400/500/600` | `#fb7185` / `#f43f5e` / `#e11d48` |
| Warning | `--warn-400/500` | `#fde68a` / `#fbbf24` |

Tailwind: `text-brand-400` or `text-profit-*` for up; `text-loss-500` for down.

### 2.4 Surfaces (dark terminal — default)

| Token | Hex | Use |
| --- | --- | --- |
| `--background` | `#09090b` | Page / app canvas |
| `--surface-sunken` | `#0c0c0e` | Inputs, inset wells |
| `--surface` | `#111113` | Cards, panels |
| `--surface-raised` | `#18181b` | Raised chrome, menus |
| Dropdown panels (nav) | `#1a1a1c` | Orders / notif / profile menus |

### 2.5 Text & borders

| Token | Value | Use |
| --- | --- | --- |
| `--foreground` | `#fafafa` | Primary text |
| `--muted` | `#a1a1aa` | Secondary / hints |
| Zinc steps | `zinc-300` … `zinc-600` | Tertiary hierarchy |
| `--border-subtle` | `rgb(255 255 255 / 0.06)` | Default borders |
| `--border-strong` | `rgb(255 255 255 / 0.12)` | Emphasized borders |

Also common: `border-white/[0.06]` … `border-white/[0.14]`.

### 2.6 Special accents (use only when domain needs it)

| Context | Color | Notes |
| --- | --- | --- |
| Gold / metals / gold bonus | `#D4AF37` | Bonus gold only — not brand primary |
| Unread badge | `#f6465d` | Aligns with loss family |
| Funding plan accents | brand / blue / violet / amber / rose | From `funding-plans.ts` only |

### 2.7 Ambient background

```css
radial-gradient(ellipse 70% 42% at 50% -22%, rgb(4 172 121 / 0.1), transparent 58%),
radial-gradient(ellipse 45% 30% at 100% 0%, rgb(56 189 248 / 0.04), transparent 50%);
```

Keep ambient subtle. Do not stack competing colored washes.

---

## 3. Dark Mode

- **Default and only product theme today:** dark (`html { color-scheme: dark; }`).
- Do not ship light-mode pages unless a dedicated light token set is added here first.
- Prefer semantic tokens (`bg-background`, `bg-surface`, `text-foreground`, `text-muted`) over raw hex when possible.
- Hardcoded `#09090b` / `#0c0c0e` / `#1a1a1c` are allowed when matching existing terminal chrome.

---

## 4. Typography

### 4.1 Fonts

| Role | Family | CSS var | Load |
| --- | --- | --- | --- |
| Latin brand / LTR display | **Oxanium** | `--font-display` / `.font-latin-display` | `next/font` |
| Body LTR | **Oxanium** (+ IRANSansX fallback) | `--font-body` | `next/font` |
| Body RTL (fa/ar) | **IRANSansX** | `--font-fa-body` | `/fonts/iransans` `@font-face` |
| Display RTL (fa/ar) | **Kalameh** | `--font-fa-display` / `.font-fa-display` | `/fonts/kalame` `@font-face` |
| Mono / numbers | **Geist Mono** | `--font-geist-mono` | `next/font` |

Usage:

- CELORAX wordmark / Latin brand: `.font-latin-display` (Oxanium)
- RTL headlines: `.font-fa-display` (Kalameh); RTL body: IRANSansX via `[dir="rtl"]`
- LTR headlines: `.font-latin-display` or `font-[family-name:var(--font-display)]`
- Prices / PnL / UID: `font-mono tabular-nums`

### 4.2 Scale (prefer these sizes)

| Role | Size | Weight |
| --- | --- | --- |
| Hero display | `clamp(1.8rem … 2.85rem)` or larger brand marks | 600–700 |
| Page H1 | `clamp(1.45rem, 3.2vw, 2.15rem)` | 600 |
| Section H2 | `14–17px` | 600 |
| Body | `13–15px` | 400–500 |
| Meta / labels | `10–12px` | 500–600 |
| Eyebrow | `11px`, `uppercase`, `tracking-[0.18em–0.22em]` | 600 |
| Micro | `9–10px` | 500 |

Line height: relaxed for body (`leading-relaxed`), tight for display (`leading-tight` / `leading-[1.08]`).

**Never** invent one-off font sizes per component without matching an existing step.

---

## 5. Spacing

- Base unit: **8px** (Tailwind `2` = 8px).
- Prefer: `1.5 / 2 / 3 / 4 / 5 / 6 / 8 / 10` (6–40px).
- Page gutters: `px-5 sm:px-8` or `clamp` landing gutters.
- Content max widths: marketing `max-w-3xl`–`max-w-6xl`; trading desks full-bleed.

---

## 6. Radius

| Token | Value | Use |
| --- | --- | --- |
| `--radius-sm` | `0.5rem` (8px) | Inputs, small controls |
| `--radius-md` | `0.75rem` (12px) | Buttons, list rows |
| `--radius-lg` | `1rem` (16px) | Cards |
| `--radius-xl` | `1.25rem` (20px) | Large panels / menus |

Tailwind mapping: `rounded-lg` ≈ sm/md, `rounded-xl` ≈ md/lg, `rounded-2xl` ≈ xl.

**FAB / avatar:** `rounded-full` OK.  
Avoid rounding every marketing block into soft blobs.

---

## 7. Shadow & Elevation

| Token | Use |
| --- | --- |
| `--shadow-elevated` | Cards sitting on canvas |
| `--shadow-floating` | Dropdowns, popovers (`shadow-floating`) |
| Brand CTA glow | `shadow-[0_0_20px_-6px_rgb(4_172_121_/_0.45)]` |
| FAB glow | `shadow-[0_12px_40px_-10px_rgba(4,172,121,0.65)]` |

Prefer hairline border + soft shadow over heavy multi-layer stacks.

Glass:

```css
.glass-panel {
  background: rgb(17 17 19 / 0.72);
  border: 1px solid rgb(255 255 255 / 0.06);
  backdrop-filter: blur(16px);
}
```

---

## 8. Icon Style

- Library: **lucide-react**
- Default stroke: `1.75`–`1.85`
- Sizes: `12 / 14 / 16 / 18 / 20 / 22`
- Color: `text-zinc-400` idle → `text-white` / `text-brand-400` active
- Prefer outline icons; avoid filled emoji-as-icon except rare marketing copy

---

## 9. Components

### Buttons

| Variant | Style |
| --- | --- |
| Primary | `bg-brand-500 text-[#09090b] hover:bg-brand-400` + optional brand glow |
| Secondary | `border border-white/14 text-white hover:border-brand-400/45 hover:bg-brand-500/10` |
| Ghost | `text-muted hover:text-foreground hover:bg-white/[0.06]` |
| Danger | `text-loss-500` / `hover:bg-loss-500/10` |
| Icon | `h-9 w-9` grid, `rounded-lg` |
| Disabled | `disabled:opacity-40`–`60` |
| Loading | disable + busy label / spinner |

All interactive controls need hover, focus-visible, active, disabled.

### Inputs

- Surface: `bg-surface-sunken` or `bg-black/40` / `#09090b`
- Border: `border-white/10` → `focus:border-brand-500/40`–`50`
- Height rhythm: `h-9`–`h-11` for single-line

### Cards / panels

- Default trading: border `white/[0.06–0.08]`, bg `#0c0c0e`–`#121214` / `bg-surface`
- Prefer edge-to-edge sections over nested card-in-card
- Hero marketing: one composition; no card clutter in first viewport

### Dropdowns (nav)

- Width: `min(18–22rem, 100vw - 1.5rem)`
- Bg: `#1a1a1c`, border `white/[0.08]`, shadow floating
- z-index: nav chrome ~`z-[80]`–`z-[200]`

---

## 10. Motion

| Token / class | Intent |
| --- | --- |
| `landing-fade-up` | Section entrance |
| `landing-cta-pulse` | Primary CTA presence |
| `fadeUp` / `funding-pool-in` | Soft reveal |
| `ambient-drift` | Background glow only |
| FAB | `hover:scale-[1.03] active:scale-[0.98]` |

Easing preference: `cubic-bezier(0.22, 1, 0.36, 1)`.

**Rules:**

- Motion supports hierarchy — never decorative noise
- Always respect `prefers-reduced-motion: reduce`
- 2–3 intentional motions max on visually led pages

---

## 11. Layout & Density

- Site shell: sticky/top navbar + scrollable `data-site-main`
- Trading desks: maximize chart/order real estate; compact chrome
- Marketing pages: ContentShell / max-width columns, brand green eyebrow
- Mobile: every flow usable; FAB clears safe areas (`bottom-6 end-4`)

---

## 12. Accessibility

- WCAG AA contrast on text vs surfaces
- Focus rings via brand border / visible outline
- Icon-only buttons require `aria-label`
- Do not rely on color alone for PnL — keep sign/`+`/`-` or labels

---

## 13. Do / Don't

**Do**

- Use `--brand-500` as the single primary action color
- Keep zinc near-black canvas
- Use IRANSansX for RTL body and Kalameh for RTL display headlines
- Match existing radius / shadow tokens

**Don't**

- Introduce purple primary themes or Inter/Roboto as brand fonts
- Put white text on `brand-500` fills
- Invent a second green for “profit” that fights brand green
- Add light mode ad-hoc
- Copy BingX/Binance blue as CELORAX primary (reference UX structure only)

---

## 14. Implementation Checklist (every UI task)

1. Colors from this file / `globals.css` only  
2. Type roles respected (display / body / mono)  
3. 8px spacing rhythm  
4. Radius + shadow from tokens  
5. Button/input states complete  
6. RTL checked when `dir=rtl`  
7. Reduced motion respected  
8. Matches surrounding CELORAX screens  

Only ship when the screen feels like the same product as the rest of the terminal.
