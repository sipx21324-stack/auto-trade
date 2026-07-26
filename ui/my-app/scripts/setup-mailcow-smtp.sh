#!/usr/bin/env bash
# Create celorax.com + info@ mailbox in Mailcow and wire SMTP_PASS into .env.local.
# Usage: bash scripts/setup-mailcow-smtp.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MAILCOW_DIR="${MAILCOW_DIR:-/root/app/auto-trade/docker/mailcow}"
ENV_LOCAL="${ROOT}/.env.local"
DOMAIN="celorax.com"
LOCAL_PART="info"
EMAIL="${LOCAL_PART}@${DOMAIN}"

if [[ ! -f "${MAILCOW_DIR}/mailcow.conf" ]]; then
  echo "mailcow.conf not found at ${MAILCOW_DIR}" >&2
  exit 1
fi

# shellcheck disable=SC1091
source "${MAILCOW_DIR}/mailcow.conf"

API_KEY="$(openssl rand -hex 24)"
MAILBOX_PASS="${MAILBOX_PASS:-$(openssl rand -base64 18 | tr -d '/+=' | head -c 20)}"

echo "==> Ensuring Mailcow API key (localhost only)"
docker exec mailcowdockerized-mysql-mailcow-1 mysql -u"${DBUSER}" -p"${DBPASS}" "${DBNAME}" \
  -e "INSERT INTO api (api_key, allow_from, skip_ip_check, access, active)
      VALUES ('${API_KEY}', '127.0.0.1,::1', 1, 'rw', 1)
      ON DUPLICATE KEY UPDATE active=1, allow_from='127.0.0.1,::1', skip_ip_check=1;" \
  2>/dev/null

API="http://127.0.0.1:8080/api/v1"
HDR=(-H "Host: mail.celorax.com" -H "X-API-Key: ${API_KEY}" -H "Content-Type: application/json")

echo "==> Creating domain ${DOMAIN} (idempotent)"
curl -sS "${API}/add/domain" "${HDR[@]}" -d "{
  \"domain\": \"${DOMAIN}\",
  \"description\": \"CELORAX\",
  \"aliases\": 400,
  \"mailboxes\": 50,
  \"defquota\": 3072,
  \"maxquota\": 10240,
  \"quota\": 10240,
  \"active\": 1
}" >/tmp/mc_add_domain.json || true
echo "    domain response: $(head -c 200 /tmp/mc_add_domain.json)"

echo "==> Creating mailbox ${EMAIL}"
curl -sS "${API}/add/mailbox" "${HDR[@]}" -d "{
  \"local_part\": \"${LOCAL_PART}\",
  \"domain\": \"${DOMAIN}\",
  \"name\": \"CELORAX\",
  \"password\": \"${MAILBOX_PASS}\",
  \"password2\": \"${MAILBOX_PASS}\",
  \"quota\": 3072,
  \"active\": 1,
  \"force_pw_update\": 0,
  \"tls_enforce_in\": 0,
  \"tls_enforce_out\": 0
}" >/tmp/mc_add_mailbox.json
echo "    mailbox response: $(head -c 300 /tmp/mc_add_mailbox.json)"

# If mailbox already exists, try password update
if grep -qi 'mailbox_invalid\|object_exists\|exists' /tmp/mc_add_mailbox.json; then
  echo "==> Mailbox may already exist — updating password"
  curl -sS "${API}/edit/mailbox" "${HDR[@]}" -d "{
    \"items\": [\"${EMAIL}\"],
    \"attr\": {
      \"password\": \"${MAILBOX_PASS}\",
      \"password2\": \"${MAILBOX_PASS}\"
    }
  }" >/tmp/mc_edit_mailbox.json
  echo "    edit response: $(head -c 300 /tmp/mc_edit_mailbox.json)"
fi

echo "==> Writing SMTP_PASS into .env.local"
if [[ ! -f "${ENV_LOCAL}" ]]; then
  echo "Missing ${ENV_LOCAL}" >&2
  exit 1
fi

if grep -q '^SMTP_PASS=' "${ENV_LOCAL}"; then
  sed -i "s|^SMTP_PASS=.*|SMTP_PASS=${MAILBOX_PASS}|" "${ENV_LOCAL}"
else
  printf '\nSMTP_PASS=%s\n' "${MAILBOX_PASS}" >> "${ENV_LOCAL}"
fi

# Ensure host points at local Mailcow
for kv in \
  'SMTP_HOST=127.0.0.1' \
  'SMTP_PORT=465' \
  'SMTP_SECURE=true' \
  'SMTP_TLS_REJECT_UNAUTHORIZED=false' \
  "SMTP_USER=${EMAIL}" \
  "MAIL_FROM=${EMAIL}" \
  'MAIL_FROM_NAME=CELORAX'
do
  key="${kv%%=*}"
  if grep -q "^${key}=" "${ENV_LOCAL}"; then
    sed -i "s|^${key}=.*|${kv}|" "${ENV_LOCAL}"
  else
    printf '%s\n' "${kv}" >> "${ENV_LOCAL}"
  fi
done

echo "==> SMTP smoke test (AUTH to 127.0.0.1:465)"
ENV_LOCAL="${ENV_LOCAL}" node <<'NODE'
const nodemailer = require('nodemailer');
const fs = require('fs');
const envPath = process.env.ENV_LOCAL || '.env.local';
const env = Object.fromEntries(
  fs.readFileSync(envPath, 'utf8')
    .split('\n')
    .filter((l) => l && !l.startsWith('#') && l.includes('='))
    .map((l) => {
      const i = l.indexOf('=');
      return [l.slice(0, i), l.slice(i + 1)];
    }),
);
(async () => {
  const t = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: Number(env.SMTP_PORT || 465),
    secure: env.SMTP_SECURE !== 'false',
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
    tls: { rejectUnauthorized: false, servername: 'mail.celorax.com' },
  });
  await t.verify();
  console.log('    SMTP verify: OK');
})().catch((e) => {
  console.error('    SMTP verify FAILED:', e.message);
  process.exit(1);
});
NODE

echo
echo "Done. Restart Next.js so it reloads .env.local, then try /register again."
echo "Mailbox: ${EMAIL}"
echo "Password is stored only in ${ENV_LOCAL} (SMTP_PASS)."
