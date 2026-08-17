#!/usr/bin/env bash
# Pull tagged GHCR images and recreate the production stack.
# Run on the PRODUCTION server (not the current dev box).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
COMPOSE_FILE="${ROOT}/docker/docker-compose.production.yml"
ENV_FILE="${ROOT}/docker/.env.production"
IMAGE_TAG="${IMAGE_TAG:-}"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Missing ${ENV_FILE}"
  echo "Copy docker/.env.production.example and fill in production secrets."
  exit 1
fi

if [[ -z "$IMAGE_TAG" ]]; then
  IMAGE_TAG="$(grep -E '^IMAGE_TAG=' "$ENV_FILE" | tail -n1 | cut -d= -f2- || true)"
fi
if [[ -z "$IMAGE_TAG" ]]; then
  echo "Set IMAGE_TAG (e.g. IMAGE_TAG=v1.0.0 $0)"
  exit 1
fi

cd "${ROOT}/docker"
export IMAGE_TAG

echo "==> Deploying AutoTrade ${IMAGE_TAG}"
docker compose -f docker-compose.production.yml --env-file .env.production pull api ui
docker compose -f docker-compose.production.yml --env-file .env.production up -d --remove-orphans
docker compose -f docker-compose.production.yml --env-file .env.production ps

echo "==> Health"
sleep 3
docker compose -f docker-compose.production.yml --env-file .env.production exec -T api \
  node -e "fetch('http://127.0.0.1:5000/health').then(r=>r.json()).then(j=>{console.log(j); if(j.status!=='ok') process.exit(1)}).catch(e=>{console.error(e); process.exit(1)})"

echo "Production is on ${IMAGE_TAG}"
