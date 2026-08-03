# Next.js Architecture — CELORAX (site)

Companions: `uiux-expert.mdc`, `02-brand-identity.mdc`, `03-tech-stack-ux.mdc`.  
App root: `auto-trade/ui/my-app`.

## Out of scope for this redesign wave

- `app/adminpanel/**` — leave alone unless explicitly requested
- Do not refactor admin routes, admin DAL, or admin UI while improving `(site)`

## Folder map

```
app/
  layout.tsx                 # root: fonts, Providers, globals
  (site)/
    layout.tsx               # Navbar + footer + Support FAB
    page.tsx                 # home (RSC + metadata)
    <feature>/
      page.tsx               # RSC shell
      *-client.tsx           # interactive / live data
      actions.ts             # server actions when needed
  adminpanel/                # separate product surface
components/                  # shared UI (navbar, desks, skeletons)
  ui/                        # primitives (skeletons, etc.)
lib/                         # api client, domain helpers, i18n, motion
```

Prefer colocating feature UI under `app/(site)/<feature>/` when it is route-specific.  
Put reusable chrome in `components/`. Put pure domain/helpers in `lib/`.

## Server vs Client

**Default: Server Components.**

Use `"use client"` only when you need:

- browser APIs / events
- React Query / SWR / websockets
- Framer Motion / local UI state
- Sonner toasts / forms with RHF

Pattern:

```tsx
// page.tsx — Server
export default function Page() {
  return <FeatureClient />;
}

// feature-client.tsx — Client
"use client";
export default function FeatureClient() { ... }
```

Naming: `page.tsx` + `FeatureClient.tsx` or `feature-client.tsx` (match nearby files).

## API layer

- Browser → `api` from `lib/api-client.ts` (`baseURL: "/api"`, proxied via `next.config.ts` rewrites)
- Server → `fetch(`${BACKEND_URL}/...`)` with auth cookies/tokens (`lib/session`, `lib/dal` where applicable)
- New client data fetching: prefer `@tanstack/react-query` with per-widget loading/error
- Legacy SWR may remain; do not mix both in the same new widget without reason
- URL state: `nuqs`

Never hardcode backend host in client components.

## Feature architecture (incremental)

When touching a feature, move toward:

- clear boundary: UI / data hooks / types
- independent loading islands (Suspense or local skeletons)
- no page-wide spinner for one widget

Home example:

```
Home (RSC)
 └ HomeMarketsBoard (client)
     ├ FX board (own skeleton / error)
     └ Markets list (own skeleton / error)
```

## Naming conventions

| Kind | Convention |
| --- | --- |
| Routes | kebab folders under `(site)` |
| Pages | `page.tsx` |
| Clients | `*Client.tsx` or `*-client.tsx` |
| Server actions | `actions.ts` |
| Shared components | `PascalCase.tsx` |
| Lib modules | `kebab-case.ts` |
| i18n keys | `feature.camelCase` in `lib/i18n/register.ts` (all langs) |

## Performance defaults

- Server Components for shell/metadata
- Parallel fetches inside a feature
- Lazy-load heavy charts/dialogs (`next/dynamic`)
- Virtualize only long lists
- Respect brand + tech-stack UX rules for skeletons/toasts/motion

## Checklist before shipping a (site) change

- [ ] No adminpanel edits unless asked
- [ ] RSC kept where possible
- [ ] Client boundary justified
- [ ] API via `api` or server `BACKEND_URL`
- [ ] Per-widget loading / empty / error
- [ ] i18n fa/ar/ru/en updated together
