#!/usr/bin/env bash
# Sets the Zarinpal payment gateway on the Clicksp server, without the merchant
# id ever appearing in chat, Git, the command line, shell history or logs.
#
# Install once on the server (as root):
#   install -m 700 -o root -g root scripts/server/clicksp-set-zarinpal.sh /usr/local/sbin/clicksp-set-zarinpal
# Run it over SSH with a terminal:
#   ssh -t root@<server> /usr/local/sbin/clicksp-set-zarinpal            # choose sandbox or live
#   ssh -t root@<server> /usr/local/sbin/clicksp-set-zarinpal --status   # show the current mode (id masked)
#   ssh -t root@<server> /usr/local/sbin/clicksp-set-zarinpal --off      # take Zarinpal off the server
# CLICKSP_DIR (default /opt/clicksp) and ENV_FILE (default $CLICKSP_DIR/.env)
# point it at another installation.
#
# What it does:
# 1. Asks for the mode: sandbox (Zarinpal's test service, no money moves; a
#    random UUID is used as merchant id, as Zarinpal's sandbox docs say; only
#    on a server whose APP_ENV is not production, because a sandbox payment
#    marks the order paid) or live (asks for the 36-character merchant id
#    with hidden input).
# 2. Checks the id with Zarinpal itself: a payment request for 10,000 Rial
#    that nobody pays (it simply expires). Zarinpal's answer tells whether the
#    merchant id is active and the site's domain is the one registered.
#    Nothing is changed if Zarinpal refuses it.
# 3. Writes ZARINPAL_MERCHANT_ID, ZARINPAL_SANDBOX and PAYMENT_PROVIDERS into
#    the server .env (mode 600, the old file kept as a backup), restarts the
#    app and checks it answers. If it does not, the old .env is put back.
# Only Zarinpal's own hosts (payment.zarinpal.com, sandbox.zarinpal.com),
# reachable on the Iranian network, are contacted.
set -euo pipefail
umask 077

CLICKSP_DIR="${CLICKSP_DIR:-/opt/clicksp}"
ENV_FILE="${ENV_FILE:-$CLICKSP_DIR/.env}"

say() { printf '%s\n' "$*"; }
fail() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || fail "run as root"
[[ -f "$ENV_FILE" ]] || fail "$ENV_FILE not found (set CLICKSP_DIR or ENV_FILE)"
command -v curl >/dev/null || fail "curl is not installed"

# Value of KEY in the .env (last one wins), without the surrounding quotes.
env_get() {
  local key="$1" line value=""
  while IFS= read -r line || [[ -n "$line" ]]; do
    if [[ "$line" == "$key="* ]]; then
      value="${line#"$key="}"
      value="${value%\"}"; value="${value#\"}"; value="${value%\'}"; value="${value#\'}"
    fi
  done <"$ENV_FILE"
  printf '%s' "$value"
}

# Writes the .env again with the given KEY=VALUE pairs set (replaced in place,
# or added at the end). Values travel through the environment of this shell
# only, never through a command's arguments.
env_write() {
  local tmp line key done_keys="" pair k
  tmp="$(mktemp "$ENV_FILE.new.XXXXXX")"
  while IFS= read -r line || [[ -n "$line" ]]; do
    key="${line%%=*}"
    if [[ "$line" == *=* ]] && [[ -n "${NEW_VALUES[$key]+x}" ]]; then
      [[ " $done_keys " == *" $key "* ]] && continue
      printf '%s=%s\n' "$key" "${NEW_VALUES[$key]}" >>"$tmp"
      done_keys="$done_keys $key"
    else
      printf '%s\n' "$line" >>"$tmp"
    fi
  done <"$ENV_FILE"
  for k in "${!NEW_VALUES[@]}"; do
    [[ " $done_keys " == *" $k "* ]] || printf '%s=%s\n' "$k" "${NEW_VALUES[$k]}" >>"$tmp"
  done
  chmod 600 "$tmp"
  chown --reference="$ENV_FILE" "$tmp" 2>/dev/null || true
  mv -f "$tmp" "$ENV_FILE"
}

# PAYMENT_PROVIDERS with zarinpal added (add=1) or removed (add=0).
providers_with() {
  local add="$1" current item out=""
  current="$(env_get PAYMENT_PROVIDERS)"
  IFS=',' read -ra items <<<"$current"
  for item in "${items[@]}"; do
    item="$(printf '%s' "$item" | tr -d '[:space:]' | tr '[:upper:]' '[:lower:]')"
    [[ -z "$item" || "$item" == "zarinpal" || "$item" == "fake" ]] && continue
    out="${out:+$out,}$item"
  done
  [[ "$add" == 1 ]] && out="${out:+$out,}zarinpal"
  printf '%s' "$out"
}

app_url() {
  local url
  url="$(env_get APP_URL)"
  [[ -n "$url" ]] || url="https://clicksp.ir"
  url="${url%/}"
  [[ "$url" =~ ^https?://[A-Za-z0-9.-]+(:[0-9]+)?$ ]] || fail "APP_URL in $ENV_FILE is not a plain site address"
  printf '%s' "$url"
}

# A copy of the .env readable by root only.
backup_env() {
  local backup
  backup="$ENV_FILE.bak-zarinpal-$(date -u +%Y%m%dT%H%M%SZ)"
  install -m 600 "$ENV_FILE" "$backup"
  printf '%s' "$backup"
}

health_check() {
  local port i
  port="$(env_get APP_PORT)"; port="${port:-3000}"
  for i in $(seq 1 30); do
    if curl -fsS -m 5 "http://127.0.0.1:${port}/api/health" >/dev/null 2>&1; then return 0; fi
    sleep 3
  done
  return 1
}

restart_app() {
  say "Restarting the app..."
  (cd "$CLICKSP_DIR" && docker compose --profile app up -d app) >/dev/null
  health_check
}

mask() { local v="$1"; [[ ${#v} -ge 8 ]] && printf '%s…%s' "${v:0:4}" "${v: -4}" || printf '(none)'; }

case "${1:-}" in
  --status)
    id="$(env_get ZARINPAL_MERCHANT_ID)"
    say "PAYMENT_PROVIDERS=$(env_get PAYMENT_PROVIDERS)"
    say "ZARINPAL_SANDBOX=$(env_get ZARINPAL_SANDBOX)"
    say "ZARINPAL_MERCHANT_ID=$(mask "$id")"
    exit 0
    ;;
  --off)
    backup="$(backup_env)"
    declare -A NEW_VALUES=([PAYMENT_PROVIDERS]="$(providers_with 0)" [ZARINPAL_MERCHANT_ID]="" [ZARINPAL_SANDBOX]="false")
    env_write
    if restart_app; then say "DONE: Zarinpal is off on this server. Backup: $backup"; exit 0; fi
    install -m 600 "$backup" "$ENV_FILE"; restart_app || true
    fail "the app did not come back; the previous .env was restored"
    ;;
  "") ;;
  *) fail "unknown option: $1 (use --status or --off)" ;;
esac

[[ -t 0 ]] || fail "run with a terminal: ssh -t root@<server> /usr/local/sbin/clicksp-set-zarinpal"

say "Zarinpal setup for $(app_url)"
say "  1) Sandbox test: Zarinpal's test service, no real money moves"
say "  2) Live: real payments with the store's merchant id"
read -r -p "Choose 1 or 2: " mode
case "$mode" in
  1)
    [[ "$(env_get APP_ENV)" != "production" ]] || fail "this is the live store (APP_ENV=production): a sandbox payment would mark a real order paid without money, so sandbox is refused here. Use a staging server, or test live with a small real payment. Nothing was changed."
    sandbox=true
    host="sandbox.zarinpal.com"
    merchant="$(cat /proc/sys/kernel/random/uuid)"
    say "Sandbox: using a random test merchant id (Zarinpal's sandbox accepts any UUID)."
    ;;
  2)
    sandbox=false
    host="payment.zarinpal.com"
    read -r -s -p "Paste the 36-character merchant id (hidden), then Enter: " merchant
    printf '\n'
    ;;
  *) fail "choose 1 or 2" ;;
esac
merchant="$(printf '%s' "$merchant" | tr -d '[:space:]' | tr '[:upper:]' '[:lower:]')"
[[ "$merchant" =~ ^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$ ]] || fail "that is not a 36-character merchant id (like xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx). Nothing was changed."

say "Checking with Zarinpal ($host)..."
callback="$(app_url)/api/webhooks/payments/zarinpal?ref=setup_check"
# The body goes through stdin, so the merchant id is never a command argument.
answer="$(printf '{"merchant_id":"%s","amount":10000,"currency":"IRR","description":"Clicksp setup check","callback_url":"%s"}' "$merchant" "$callback" |
  curl -sS -m 20 -X POST "https://$host/pg/v4/payment/request.json" -H 'Content-Type: application/json' -H 'Accept: application/json' --data-binary @- 2>&1)" || {
  fail "could not reach $host from this server (no internet route or timeout). Nothing was changed. Details: ${answer:0:200}"
}
code="$(printf '%s' "$answer" | grep -oE '"code"[[:space:]]*:[[:space:]]*-?[0-9]+' | head -1 | grep -oE -- '-?[0-9]+$' || true)"
case "$code" in
  100) say "Zarinpal accepted the merchant id (test request created; it is never paid and simply expires)." ;;
  -9) fail "Zarinpal: validation error (-9). Check the merchant id. Nothing was changed." ;;
  -10) fail "Zarinpal: merchant id or server IP not valid (-10). Check the id in the Zarinpal panel, and the IP restriction of the terminal if one is set. Nothing was changed." ;;
  -11) fail "Zarinpal: this merchant id is not active yet (-11). Wait for Zarinpal to approve the terminal, or ask their support. Nothing was changed." ;;
  -12) fail "Zarinpal: too many attempts (-12). Try again in a few minutes. Nothing was changed." ;;
  -14) fail "Zarinpal: the site's domain ($(app_url)) is not the domain registered for this terminal (-14). Register it in the Zarinpal panel. Nothing was changed." ;;
  -15|-16|-17|-18|-19) fail "Zarinpal refused this terminal ($code). Ask Zarinpal support. Nothing was changed." ;;
  "") fail "Zarinpal answered without a result code. Nothing was changed. Answer: ${answer:0:200}" ;;
  *) fail "Zarinpal refused the request (code $code). Nothing was changed." ;;
esac

backup="$(backup_env)"
declare -A NEW_VALUES=([ZARINPAL_MERCHANT_ID]="$merchant" [ZARINPAL_SANDBOX]="$sandbox" [PAYMENT_PROVIDERS]="$(providers_with 1)")
env_write
unset merchant NEW_VALUES

if restart_app; then
  say "DONE: Zarinpal is set up in $([[ $sandbox == true ]] && printf 'SANDBOX (test)' || printf 'LIVE') mode."
  say "Next: in the admin panel open Payments and press 'Switch on' next to Zarinpal."
  say "Backup of the previous settings: $backup"
else
  install -m 600 "$backup" "$ENV_FILE"
  restart_app || true
  fail "the app did not come back healthy; the previous .env was restored."
fi
