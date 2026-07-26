#!/usr/bin/env bash
# Install host crontab that drains the Redis email queue via Next.js.
# Usage: bash scripts/install-email-cron.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ENV_LOCAL="${ROOT}/.env.local"

if [[ ! -f "${ENV_LOCAL}" ]]; then
  echo "Missing ${ENV_LOCAL}" >&2
  exit 1
fi

SECRET="$(grep -E '^CRON_SECRET=' "${ENV_LOCAL}" | head -1 | cut -d= -f2-)"
if [[ -z "${SECRET}" ]]; then
  echo "CRON_SECRET is empty in .env.local" >&2
  exit 1
fi

CRON_LINE="* * * * * curl -fsS -H \"Authorization: Bearer ${SECRET}\" http://127.0.0.1:3000/cron/process-emails >> /var/log/celorax-email-cron.log 2>&1"

( crontab -l 2>/dev/null | grep -v 'cron/process-emails' || true; echo "${CRON_LINE}" ) | crontab -
echo "Installed crontab:"
crontab -l | grep process-emails
touch /var/log/celorax-email-cron.log
echo "Log: /var/log/celorax-email-cron.log"
