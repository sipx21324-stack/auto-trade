# Changelog

## 1.0.0 — 2026-08-17

First production release.

- GitHub Actions CI on `main` / PRs (backend + frontend build)
- Release workflow: tag `v*` publishes API and UI images to GHCR
- Production deploy is a separate server (`docker-compose.production.yml` + `scripts/deploy-production.sh`)
- Dev stays on the current machine (`docker-compose.yml`, local Node processes)
