#!/usr/bin/env bash
# Sets Melipayamak (ملی پیامک) as the SMS provider for customer sign-in on the
# Clicksp server, without the panel password ever appearing in chat, Git, a
# command line, shell history or logs.
#
# Run it over SSH with a terminal (the repository is at /opt/clicksp):
#   ssh -t root@<server> bash /opt/clicksp/scripts/server/clicksp-set-melipayamak.sh
#   ... clicksp-set-melipayamak.sh --status   # show the current settings (password hidden)
#   ... clicksp-set-melipayamak.sh --off      # turn phone sign-in off (SMS_PROVIDER=none)
# CLICKSP_DIR (default /opt/clicksp), ENV_FILE (default $CLICKSP_DIR/.env) and
# RESTART_CMD (default: docker compose --profile app up -d app) can be overridden
# by the operator (trusted input: it runs as root).
#
# What it does:
# 1. Asks for the Melipayamak panel username, password (hidden input), the
#    approved pattern's number (bodyId; its text must contain {0}) or, without
#    a pattern, a dedicated sender line, and your own mobile number.
# 2. Sends one test sign-in code to that number through Melipayamak itself
#    (the same request the site makes). Nothing is changed if Melipayamak
#    refuses it; its error code is explained.
# 3. Writes SMS_PROVIDER=melipayamak and the MELIPAYAMAK_* values into the
#    server .env (mode 600, old file kept as a backup), restarts the app and
#    checks it answers. If it does not, the old .env is put back.
# Only rest.payamak-panel.com (Melipayamak's REST host, HTTPS) is contacted.
set -euo pipefail
umask 077

CLICKSP_DIR="${CLICKSP_DIR:-/opt/clicksp}"
ENV_FILE="${ENV_FILE:-$CLICKSP_DIR/.env}"
RESTART_CMD="${RESTART_CMD:-docker compose --profile app up -d app}"
API="https://rest.payamak-panel.com/api/SendSMS"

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

# Rewrites the .env with the NEW_VALUES pairs set (replaced in place, or added
# at the end). Values are single-quoted so Compose takes them literally (a
# password may contain $ or #).
env_write() {
  local tmp line key done_keys="" k
  tmp="$(mktemp "$ENV_FILE.new.XXXXXX")"
  while IFS= read -r line || [[ -n "$line" ]]; do
    key="${line%%=*}"
    if [[ "$line" == *=* ]] && [[ -n "${NEW_VALUES[$key]+x}" ]]; then
      [[ " $done_keys " == *" $key "* ]] && continue
      printf "%s='%s'\n" "$key" "${NEW_VALUES[$key]}" >>"$tmp"
      done_keys="$done_keys $key"
    else
      printf '%s\n' "$line" >>"$tmp"
    fi
  done <"$ENV_FILE"
  for k in "${!NEW_VALUES[@]}"; do
    [[ " $done_keys " == *" $k "* ]] || printf "%s='%s'\n" "$k" "${NEW_VALUES[$k]}" >>"$tmp"
  done
  chmod 600 "$tmp"
  chown --reference="$ENV_FILE" "$tmp" 2>/dev/null || true
  mv -f "$tmp" "$ENV_FILE"
}

# A root-only copy of the .env; only the newest three copies are kept,
# since each one holds the previous secrets.
backup_env() {
  local backup old
  backup="$ENV_FILE.bak-melipayamak-$(date -u +%Y%m%dT%H%M%SZ)"
  install -m 600 "$ENV_FILE" "$backup"
  while IFS= read -r old; do rm -f -- "$old"; done < <(ls -1t "$ENV_FILE".bak-melipayamak-* 2>/dev/null | tail -n +4)
  printf '%s' "$backup"
}

# Puts the backup back, keeping the .env's owner.
restore_env() {
  local owner
  owner="$(stat -c '%u:%g' "$ENV_FILE")"
  install -m 600 "$1" "$ENV_FILE"
  chown "$owner" "$ENV_FILE" 2>/dev/null || true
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
  (cd "$CLICKSP_DIR" && $RESTART_CMD) >/dev/null || return 1
  health_check
}

urlencode() {
  local LC_ALL=C
  local s="$1" out="" c i
  for ((i = 0; i < ${#s}; i++)); do
    c="${s:i:1}"
    case "$c" in
      [A-Za-z0-9.~_-]) out+="$c" ;;
      *) out+="$(printf '%%%02X' "'$c")" ;;
    esac
  done
  printf '%s' "$out"
}

explain() {
  case "$1" in
    -111) say "this server's IP is not allowed for the API: add it in the panel's web service settings" ;;
    -110) say "the panel requires an API key instead of the password: create one in the panel (web service / developers > API key) and enter it at the password prompt" ;;
    -10) say "the variables contain a link" ;;
    -7) say "sender line error; ask Melipayamak support" ;;
    -6) say "Melipayamak internal error; try again later" ;;
    -5) say "the text does not match the pattern: the pattern must have exactly one variable, {0}" ;;
    -4) say "the pattern number (bodyId) is wrong or the pattern is not approved yet" ;;
    -3) say "the sender line is not defined in the system" ;;
    -2) say "too many receivers" ;;
    -1) say "no access to this service: turn on web service (API) access in the panel" ;;
    0) say "wrong username or password, or web service access is off / this server's IP is not allowed" ;;
    2) say "not enough credit: top up the Melipayamak account" ;;
    6) say "Melipayamak is updating its system; try again later" ;;
    7) say "the text contains a filtered word" ;;
    10) say "the account is not active" ;;
    11) say "not sent" ;;
    12) say "the account's documents are incomplete: finish verification in the panel" ;;
    16) say "receiver number not found" ;;
    17) say "the text is empty" ;;
    35) say "this mobile number is on the telecom blacklist for advertising SMS; use a pattern (bodyId)" ;;
    *) say "unknown code; look it up in Melipayamak's web service docs" ;;
  esac
}

case "${1:-}" in
  --status)
    say "SMS_PROVIDER=$(env_get SMS_PROVIDER)"
    say "MELIPAYAMAK_USERNAME=$(env_get MELIPAYAMAK_USERNAME)"
    [[ -n "$(env_get MELIPAYAMAK_PASSWORD)" ]] && say "MELIPAYAMAK_PASSWORD=(set, hidden)" || say "MELIPAYAMAK_PASSWORD=(not set)"
    say "MELIPAYAMAK_BODY_ID=$(env_get MELIPAYAMAK_BODY_ID)"
    say "MELIPAYAMAK_FROM=$(env_get MELIPAYAMAK_FROM)"
    exit 0
    ;;
  --off)
    backup="$(backup_env)"
    declare -A NEW_VALUES=([SMS_PROVIDER]="none")
    env_write
    if restart_app; then say "DONE: phone sign-in is off. Backup: $backup"; exit 0; fi
    restore_env "$backup"; restart_app || true
    fail "the app did not come back; the previous .env was restored"
    ;;
  "") ;;
  *) fail "unknown option: $1 (use --status or --off)" ;;
esac

[[ -t 0 ]] || fail "run with a terminal: ssh -t root@<server> bash $0"

say "Melipayamak SMS setup for customer sign-in"
read -r -p "Melipayamak panel username: " username
username="$(printf '%s' "$username" | tr -d '[:space:]')"
[[ "$username" =~ ^[A-Za-z0-9._@+-]{1,100}$ ]] || fail "the username is empty or has characters a Melipayamak username does not use. Nothing was changed."
IFS= read -r -s -p "Melipayamak API key from the panel (or the panel password if the panel allows it), hidden, then Enter: " password
printf '\n'
[[ -n "$password" ]] || fail "the password is empty. Nothing was changed."
[[ "$password" != *"'"* && "$password" != *$'\n'* ]] || fail "the password contains a ' character, which the .env cannot hold safely. Change it in the panel. Nothing was changed."
read -r -p "Pattern number (bodyId) of the approved sign-in pattern (Enter to skip if you use a dedicated line): " body_id
body_id="$(printf '%s' "$body_id" | tr -d '[:space:]')"
from=""
if [[ -z "$body_id" ]]; then
  read -r -p "Dedicated sender line number (e.g. 5000...): " from
  from="$(printf '%s' "$from" | tr -d '[:space:]')"
  [[ "$from" =~ ^\+?[0-9]{3,20}$ ]] || fail "give either a pattern number or a sender line number. Nothing was changed."
else
  [[ "$body_id" =~ ^[0-9]{1,12}$ ]] || fail "the pattern number must be digits only. Nothing was changed."
fi
read -r -p "Your own mobile number for a test code (09...): " test_to
test_to="$(printf '%s' "$test_to" | tr -d '[:space:]')"
[[ "$test_to" =~ ^(\+98|0098|98|0)?(9[0-9]{9})$ ]] || fail "that is not an Iranian mobile number. Nothing was changed."
test_to="0${BASH_REMATCH[2]}"
code="$(( (RANDOM % 900000) + 100000 ))"

# The form body goes through a root-only temp file, so the password is never a command argument.
form="$(mktemp)"
trap 'rm -f "$form"' EXIT
if [[ -n "$body_id" ]]; then
  endpoint="$API/BaseServiceNumber"
  printf 'username=%s&password=%s&to=%s&text=%s&bodyId=%s' \
    "$(urlencode "$username")" "$(urlencode "$password")" "$test_to" "$code" "$body_id" >"$form"
else
  endpoint="$API/SendSMS"
  printf 'username=%s&password=%s&to=%s&from=%s&text=%s&isflash=false' \
    "$(urlencode "$username")" "$(urlencode "$password")" "$test_to" "$(urlencode "$from")" \
    "$(urlencode "Clicksp test code: $code")" >"$form"
fi

say "Sending a test code to $test_to through Melipayamak..."
answer="$(curl -sS -m 20 -X POST "$endpoint" -H 'Content-Type: application/x-www-form-urlencoded' -H 'Accept: application/json' --data-binary @"$form" 2>&1)" || {
  fail "could not reach rest.payamak-panel.com from this server (no route or timeout). Nothing was changed. Details: ${answer:0:200}"
}
rm -f "$form"
ret="$(printf '%s' "$answer" | grep -oE '"RetStatus"[[:space:]]*:[[:space:]]*-?[0-9]+' | head -1 | grep -oE -- '-?[0-9]+$' || true)"
value="$(printf '%s' "$answer" | grep -oE '"Value"[[:space:]]*:[[:space:]]*"?-?[0-9]+' | head -1 | grep -oE -- '-?[0-9]+$' || true)"
if [[ "$ret" == "1" && "$value" =~ ^[0-9]{4,}$ ]]; then
  say "Melipayamak accepted the test message (id $value). The code sent is $code."
else
  [[ -n "$value" ]] || fail "Melipayamak answered without a result. Nothing was changed. Answer: ${answer:0:200}"
  fail "Melipayamak refused the message (code $value): $(explain "$value"). Nothing was changed."
fi

backup="$(backup_env)"
declare -A NEW_VALUES=(
  [SMS_PROVIDER]="melipayamak"
  [MELIPAYAMAK_USERNAME]="$username"
  [MELIPAYAMAK_PASSWORD]="$password"
  [MELIPAYAMAK_BODY_ID]="$body_id"
  [MELIPAYAMAK_FROM]="$from"
)
env_write
unset password NEW_VALUES

if restart_app; then
  say "DONE: customer sign-in now sends codes with Melipayamak."
  say "Check: open the site's /fa/login, enter your number and sign in with the code you receive."
  say "Backup of the previous settings: $backup"
else
  restore_env "$backup"
  restart_app || true
  fail "the app did not come back healthy; the previous .env was restored."
fi
