# Frontend Tech Stack & UX Rules

Companion to `uiux-expert.mdc` and `02-brand-identity.mdc`.  
Stack lives in `auto-trade/ui/my-app`.

If a required library is missing, install it automatically.

## Required libraries

- `framer-motion`
- `sonner`
- `class-variance-authority`
- `clsx`
- `tailwind-merge`
- `lucide-react`
- `react-hook-form` + `zod` + `@hookform/resolvers`
- `react-use`
- `cmdk`
- `vaul`
- `react-intersection-observer`
- `@tanstack/react-query`
- `@tanstack/react-table`
- `nuqs`

### Helpers already in repo

- `cn()` → `lib/utils.ts` (clsx + tailwind-merge)
- Toasts → `components/Toast.tsx` (Sonner)
- Motion presets → `lib/motion.ts`
- Skeletons → `components/ui/skeletons.tsx`
- Providers → `QueryClientProvider` + `NuqsAdapter` + Sonner in `components/Providers.tsx`

---

## Toast (Sonner)

**Never** use `alert()`, `confirm()`, or `window.prompt`.

Use `useToast()` or `toast` from `@/components/Toast`.

Requirements (already wired):

- Position: **top-right**
- Glass: translucent surface + backdrop blur
- Rounded XL, soft floating shadow
- Tones: success · warning · error · loading · info
- Support: promise toast, undo action
- Theme: `system` (dark product default; light-capable)

```tsx
const { toast, success, error, promise, undo } = useToast();
success("Order filled");
error("Insufficient margin");
promise(submit(), { loading: "Submitting…", success: "Done", error: "Failed" });
undo("Order cancelled", () => restore());
```

---

## Motion (Framer Motion)

Feel like Linear / Stripe / Raycast / Vercel — **never over-animate**.

Prefer presets in `lib/motion.ts`: `fadeIn`, `fadeUp`, `scaleIn`, `slideInRight`, `staggerContainer`.

Allowed patterns: fade · scale · slide · layout · stagger · `AnimatePresence`.

Trading desks: prioritize instant feedback over decoration. Respect `prefers-reduced-motion`.

---

## Data fetching (React Query)

Prefer `@tanstack/react-query` for client data:

- Cache + dedupe
- Parallel queries per widget
- Per-component `isLoading` / `isError` / `refetch`
- Do not block the whole page on one slow API

Keep Server Components as default for initial HTML. Use client queries for live/refetching widgets.

SWR may remain in legacy modules — new work should use React Query unless touching existing SWR codepaths.

URL state: prefer `nuqs` over ad-hoc `useSearchParams` parsing.

---

## Loading strategy

- Never block the whole page for one widget
- Independent loading per component
- Prefer parallel fetches
- No global spinner when only one card is loading

## Skeleton loading

Every async widget should have a matching skeleton (size = final UI, no layout shift).

Use / extend `components/ui/skeletons.tsx`:

`CardSkeleton` · `TableSkeleton` · `ChartSkeleton` · `OrderBookSkeleton` · `BalanceSkeleton` · `PortfolioSkeleton` · `TradeHistorySkeleton` · `AssetListSkeleton` · `WalletSkeleton` · `ProfileSkeleton`

Subtle shimmer only (`skeleton-shimmer` in `globals.css`).

## Suspense

Prefer React Suspense. Wrap each async island separately:

```
Dashboard
 ├ Balance
 ├ Wallet
 ├ Open Orders
 ├ Trade History
 ├ Portfolio
 └ News
```

Never wait for every API before painting anything.

---

## Exchange UX

Design like a professional crypto exchange:

Fast · responsive · data-first · real-time feel · instant feedback · minimal latency perception · perceived performance first.

No unnecessary animations on order tickets / order books / charts.

## Empty states

Never leave blank voids. Explain why empty + helpful CTA.

## Error states

Recover per component: message + Retry. Do not crash the page.

## Code splitting

Lazy-load heavy charts, dialogs, editors (`next/dynamic` / `React.lazy`).

## Performance

- Avoid unnecessary re-renders
- Memoize expensive pure views when needed
- Virtualize long tables (`@tanstack/react-table` + virtualization when lists are long)
- Optimistic UI where safe (cancel order, prefs)
- Server Components by default; Client Components only when required (events, browser APIs, React Query, motion)

## Forms

`react-hook-form` + `zod` + `@hookform/resolvers`. Clear validation, focus, loading, error, success states.

## Overlays

- Command palette / search: `cmdk`
- Drawers / mobile sheets: `vaul`
- Icons: `lucide-react` (see brand identity stroke rules)

---

## Review before shipping

- [ ] No `alert()`
- [ ] Toast via Sonner
- [ ] Per-widget loading/error/empty
- [ ] Skeleton matches final layout
- [ ] No global blocker for local fetch
- [ ] Heavy UI code-split
- [ ] Brand tokens respected
