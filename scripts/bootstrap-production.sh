#!/usr/bin/env bash
# First-time setup on a NEW production server.
# This machine should not be the current dev server (ports 80/443 already in use there).
set -euo pipefail

APP_DIR="${APP_DIR:-/app/stage/auto-trade}"
REPO_URL="${REPO_URL:-https://github.com/sipx21324-stack/auto-trade.git}"
IMAGE_TAG="${IMAGE_TAG:-v1.0.0}"

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Run as root (or with sudo) so Docker can be installed if needed."
  exit 1
fi

if ! command -v docker >/dev/null 2>&1; then
  echo "==> Installing Docker"
  curl -fsSL https://get.docker.com | sh
  systemctl enable --now docker
fi

if [[ ! -d "${APP_DIR}/.git" ]]; then
  echo "==> Cloning ${REPO_URL} → ${APP_DIR}"
  git clone --branch "${IMAGE_TAG}" --depth 1 "${REPO_URL}" "${APP_DIR}"
else
  echo "==> Updating checkout in ${APP_DIR}"
  git -C "${APP_DIR}" fetch --tags origin
  git -C "${APP_DIR}" checkout "${IMAGE_TAG}"
fi

cd "${APP_DIR}"

if [[ ! -f docker/.env.production ]]; then
  cp docker/.env.production.example docker/.env.production
  echo "Edit docker/.env.production (Postgres password, IMAGE_TAG)."
fi

if [[ ! -f back/project-name/.env ]]; then
  cp back/project-name/.env.example back/project-name/.env
  echo "Edit back/project-name/.env (JWT, exchange keys, wallet seed, SMTP, …)."
fi

if [[ ! -f docker/nginx/certs/origin.crt ]]; then
  echo "Place TLS certs in docker/nginx/certs/origin.crt and origin.key"
fi

if [[ -n "${GHCR_TOKEN:-}" ]]; then
  echo "${GHCR_TOKEN}" | docker login ghcr.io -u "${GHCR_USER:-github}" --password-stdin
fi

echo
echo "Next:"
echo "  1. Fill docker/.env.production and back/project-name/.env"
echo "  2. Copy TLS certs into docker/nginx/certs/"
echo "  3. IMAGE_TAG=${IMAGE_TAG} ./scripts/deploy-production.sh"
echo "  4. Point DNS (celorax.com / sipx.ir) at this server"
