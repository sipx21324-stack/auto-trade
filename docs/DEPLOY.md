# Production deploy

This repo now splits **this current machine (dev)** from **production**.

| Environment | What runs | How it is updated |
| ----------- | --------- | ----------------- |
| Dev (this server) | `docker/docker-compose.yml` + local `npm run start:dev` / `next dev` | Manual, as today |
| Production (new server) | `docker/docker-compose.production.yml` + GHCR images | GitHub Release tag `v*` |

Do **not** start the production compose file on this box. Both stacks bind `80`/`443`.

## v1.0.0

1. Commit the CI/CD files.
2. Push `main`.
3. Tag and push a release (builds Docker images + optional auto-deploy):

```bash
git tag -a v1.0.3 -m "v1.0.3"
git push origin v1.0.3
```

GitHub Actions (`Release`) builds and publishes:

- `ghcr.io/sipx21324-stack/auto-trade-api:v1.0.3`
- `ghcr.io/sipx21324-stack/auto-trade-ui:v1.0.3`

If `PRODUCTION_HOST` + `PRODUCTION_SSH_KEY` secrets are set, the same workflow deploys to `/app/stage/auto-trade`.

## GitHub settings

### Actions variables (optional UI build-time)

- `NEXT_PUBLIC_APP_URL` — default `https://celorax.com`
- `NEXT_PUBLIC_API_URL` — leave empty (same-origin `/api`)
- `NEXT_PUBLIC_WS_URL` — leave empty (same-origin)
- `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME`
- `NEXT_PUBLIC_GOOGLE_CLIENT_ID`

### Actions secrets (when the production server exists)

| Secret | Purpose |
| ------ | ------- |
| `PRODUCTION_HOST` | Public IP / hostname of the **new** server |
| `PRODUCTION_USER` | SSH user |
| `PRODUCTION_SSH_KEY` | Private key (full PEM) |
| `PRODUCTION_PORT` | Optional, default `22` |
| `PRODUCTION_APP_DIR` | Optional, default `/app/stage/auto-trade` |
| `GHCR_TOKEN` | PAT with `read:packages` so the server can pull private images |
| `GHCR_USER` | GitHub username for `docker login ghcr.io` |

Until these secrets exist, **Deploy production** is skipped. The images are still published.

Make GHCR packages public if you do not want a pull token: GitHub → Packages → package → Package settings → Change visibility.

## New server (first boot)

```bash
# as root
export IMAGE_TAG=v1.0.0
export GHCR_TOKEN=ghp_...          # if packages are private
export GHCR_USER=sipx21324-stack
curl -fsSL https://raw.githubusercontent.com/sipx21324-stack/auto-trade/v1.0.0/scripts/bootstrap-production.sh | bash
```

Or clone and run:

```bash
git clone --branch v1.0.3 https://github.com/sipx21324-stack/auto-trade.git /app/stage/auto-trade
cd /app/stage/auto-trade
sudo APP_DIR=/app/stage/auto-trade IMAGE_TAG=v1.0.3 ./scripts/bootstrap-production.sh
```

Then:

1. Edit `/app/stage/auto-trade/docker/.env.production`
2. Edit `/app/stage/auto-trade/back/project-name/.env` (JWT, LBank/Toobit, wallet seed, SMTP, …)
3. Copy TLS certs to `/app/stage/auto-trade/docker/nginx/certs/`
4. `IMAGE_TAG=v1.0.3 ./scripts/deploy-production.sh`
5. Point DNS (`celorax.com`, `sipx.ir`, `o2trade.atmp.xyz`) at the new server

Later releases: create tag `v1.0.1` (or run **Deploy production** with that tag).
