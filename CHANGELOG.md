# Changelog

## 1.0.3 — 2026-08-18

- Fix remaining Next.js production TypeScript errors (blog locale fallback, deposit networks, desk i18n types, mega panel USD rail).
- CI workflows and Docker images use Node 24 (GitHub Actions runner default).

## 1.0.2 — 2026-08-17

- Fix UI Docker build: rename duplicate `creditAsset` in staking admin, import `OrdersShell` from the parent orders folder.

## 1.0.1 — 2026-08-17

- Stop ESLint from scanning the TradingView vendor bundle in `public/charting_library` (CI was reporting 12k+ false errors).

## 1.0.0 — 2026-08-17

First production release.

- GitHub Actions CI on `main` / PRs (backend + frontend build)
- Release workflow: tag `v*` publishes API and UI images to GHCR
- Production deploy is a separate server (`docker-compose.production.yml` + `scripts/deploy-production.sh`)
- Dev stays on the current machine (`docker-compose.yml`, local Node processes)
