#!/usr/bin/env bash
# Sets up the bot that posts newly published products to the store's Telegram
# or Bale channel, without the bot token ever appearing in chat, Git, the
# command line, shell history, the process list or logs.
#
# Install once on the server (as root):
#   install -m 700 -o root -g root scripts/server/clicksp-set-channels.sh /usr/local/sbin/clicksp-set-channels
# Run it over SSH with a terminal:
#   ssh -t root@<server> /usr/local/sbin/clicksp-set-channels telegram           # set the Telegram bot and channel
#   ssh -t root@<server> /usr/local/sbin/clicksp-set-channels bale               # set the Bale bot and channel
#   ssh -t root@<server> /usr/local/sbin/clicksp-set-channels telegram --status  # show what is set (token masked)
#   ssh -t root@<server> /usr/local/sbin/clicksp-set-channels bale --off         # take the bot off the server
# CLICKSP_DIR (default /opt/clicksp), ENV_FILE (default $CLICKSP_DIR/.env) and
# RESTART_CMD (default: docker compose --profile app up -d app) point it at
# another installation.
#
# For Telegram it first asks how posts leave the server:
#   1) directly (or through a relay abroad), with the bot token on this server;
#   2) through GitHub: the bot token and channel stay in the GitHub repository's
#      secrets, and this server keeps only a fine-grained GitHub token limited
#      to that repository with "Contents: read and write". The script checks
#      the token by sending GitHub a "clicksp-setup-check" event, which no
#      workflow listens to, so nothing is posted.
#
# What it does (direct):
# 1. Asks for the bot token (hidden input), the channel (@username or numeric
#    id) and, for Telegram only, an optional relay address (for a server that
#    can't reach api.telegram.org; Enter keeps the official address).
# 2. Checks them with the messenger itself: getMe (the token works) and
#    getChat (the bot can see the channel). Nothing is posted to the channel.
#    Nothing is changed if either check fails.
# 3. Writes <MESSENGER>_BOT_TOKEN, <MESSENGER>_CHAT_ID (and TELEGRAM_API_BASE)
#    into the server .env (mode 600, the old file kept as a backup), restarts
#    the app and checks it answers. If it does not, the old .env is put back.
# After that, switch automatic posting on in the admin panel (Telegram & Bale
# channels).
set -euo pipefail
umask 077

CLICKSP_DIR="${CLICKSP_DIR:-/opt/clicksp}"
ENV_FILE="${ENV_FILE:-$CLICKSP_DIR/.env}"
RESTART_CMD="${RESTART_CMD:-docker compose --profile app up -d app}"

say() { printf '%s\n' "$*"; }
fail() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || fail "run as root"
[[ -f "$ENV_FILE" ]] || fail "$ENV_FILE not found (set CLICKSP_DIR or ENV_FILE)"
command -v curl >/dev/null || fail "curl is not installed"

messenger="${1:-}"
case "$messenger" in
  telegram) PREFIX=TELEGRAM; NAME=Telegram; DEFAULT_BASE="https://api.telegram.org" ;;
  bale) PREFIX=BALE; NAME=Bale; DEFAULT_BASE="https://tapi.bale.ai" ;;
  *) fail "say which messenger: clicksp-set-channels telegram | bale [--status | --off]" ;;
esac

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

# Writes the .env again with the KEY=VALUE pairs in NEW_VALUES set (replaced
# in place, or added at the end). Values never pass through a command's arguments.
env_write() {
  local tmp line key done_keys="" k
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

backup_env() {
  local backup
  backup="$ENV_FILE.bak-$messenger-$(date -u +%Y%m%dT%H%M%SZ)"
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
  (cd "$CLICKSP_DIR" && $RESTART_CMD) >/dev/null || return 1
  health_check
}

mask() { local v="$1"; [[ ${#v} -ge 12 ]] && printf '%s…%s' "${v%%:*}" "${v: -3}" || printf '(none)'; }

# Calls the Bot API. The address (which holds the token) goes to curl through
# its config on stdin, never as an argument other users could see.
bot_call() {
  local base="$1" token="$2" method="$3" query="${4:-}"
  printf 'url = "%s/bot%s/%s%s"\n' "${base%/}" "$token" "$method" "$query" | curl -sS -m 20 -K - 2>&1 | sed "s/${token//\//\\/}/***/g"
}

case "${2:-}" in
  --status)
    say "${PREFIX}_BOT_TOKEN=$(mask "$(env_get "${PREFIX}_BOT_TOKEN")")"
    say "${PREFIX}_CHAT_ID=$(env_get "${PREFIX}_CHAT_ID")"
    if [[ "$messenger" == telegram ]]; then
      say "TELEGRAM_VIA=$(env_get TELEGRAM_VIA)"
      say "TELEGRAM_API_BASE=$(env_get TELEGRAM_API_BASE)"
      say "GITHUB_DISPATCH_REPO=$(env_get GITHUB_DISPATCH_REPO)"
      say "GITHUB_DISPATCH_TOKEN=$(t="$(env_get GITHUB_DISPATCH_TOKEN)"; [[ ${#t} -ge 16 ]] && printf '%s…%s' "${t:0:11}" "${t: -3}" || printf '(none)')"
    fi
    exit 0
    ;;
  --off)
    backup="$(backup_env)"
    declare -A NEW_VALUES=(["${PREFIX}_BOT_TOKEN"]="" ["${PREFIX}_CHAT_ID"]="")
    [[ "$messenger" == telegram ]] && NEW_VALUES[GITHUB_DISPATCH_TOKEN]="" && NEW_VALUES[TELEGRAM_VIA]="direct"
    env_write
    if restart_app; then say "DONE: the $NAME bot is off on this server. Backup: $backup"; exit 0; fi
    install -m 600 "$backup" "$ENV_FILE"; restart_app || true
    fail "the app did not come back; the previous .env was restored"
    ;;
  "") ;;
  *) fail "unknown option: $2 (use --status or --off)" ;;
esac

[[ -t 0 ]] || fail "run with a terminal: ssh -t root@<server> /usr/local/sbin/clicksp-set-channels $messenger"

say "$NAME channel setup"

if [[ "$messenger" == telegram ]]; then
  say "How should Telegram posts leave this server?"
  say "  1) Directly (or through a relay server abroad): the bot token is kept on this server"
  say "  2) Through GitHub (no server abroad needed): GitHub posts them, a few minutes later"
  read -r -p "Choose 1 or 2: " via
  [[ "$via" == 1 || "$via" == 2 ]] || fail "choose 1 or 2"
  if [[ "$via" == 2 ]]; then
    current_repo="$(env_get GITHUB_DISPATCH_REPO)"; current_repo="${current_repo:-technosoly/clicksp-platform}"
    read -r -p "GitHub repository (Enter keeps $current_repo): " repo
    repo="$(printf '%s' "${repo:-$current_repo}" | tr -d '[:space:]')"
    [[ "$repo" =~ ^[A-Za-z0-9-]{1,39}/[A-Za-z0-9._-]{1,100}$ ]] || fail "use owner/name. Nothing was changed."
    say "Paste the fine-grained GitHub token: only the repository $repo, permission Contents: read and write, nothing else."
    read -r -s -p "Token (hidden), then Enter: " gh_token
    printf '\n'
    gh_token="$(printf '%s' "$gh_token" | tr -d '[:space:]')"
    [[ "$gh_token" =~ ^(github_pat_[A-Za-z0-9_]{20,255}|ghp_[A-Za-z0-9]{30,255})$ ]] || fail "that doesn't look like a GitHub token (github_pat_...). Nothing was changed."
    read -r -p "The channel's @username, only to show it in the admin (Enter to skip): " chat
    chat="$(printf '%s' "$chat" | tr -d '[:space:]')"
    [[ -z "$chat" || "$chat" =~ ^(@[A-Za-z][A-Za-z0-9_]{3,63}|-?[0-9]{3,20})$ ]] || fail "use @username or the numeric id. Nothing was changed."

    say "Checking the token with GitHub (a check event no workflow listens to; nothing is posted)..."
    # The token goes to curl through its config on stdin, never as an argument.
    status="$(printf 'header = "Authorization: Bearer %s"\n' "$gh_token" |
      curl -sS -m 20 -o /dev/null -w '%{http_code}' -K - -X POST "https://api.github.com/repos/$repo/dispatches" \
        -H 'Accept: application/vnd.github+json' -H 'X-GitHub-Api-Version: 2022-11-28' -H 'User-Agent: clicksp-set-channels' \
        --data '{"event_type":"clicksp-setup-check"}' 2>/dev/null)" || fail "could not reach api.github.com from this server (no route or timeout). Nothing was changed."
    case "$status" in
      204) say "GitHub accepted the token for $repo." ;;
      401) fail "GitHub: the token is not valid (401). Nothing was changed." ;;
      403|404) fail "GitHub: this token may not start workflows in $repo ($status). Give it access to that repository with Contents: read and write. Nothing was changed." ;;
      *) fail "GitHub answered $status. Nothing was changed." ;;
    esac

    backup="$(backup_env)"
    declare -A NEW_VALUES=([TELEGRAM_VIA]="github" [GITHUB_DISPATCH_TOKEN]="$gh_token" [GITHUB_DISPATCH_REPO]="$repo" [TELEGRAM_CHAT_ID]="$chat" [TELEGRAM_BOT_TOKEN]="")
    env_write
    unset gh_token NEW_VALUES
    if restart_app; then
      say "DONE: Telegram posts go through GitHub ($repo)."
      say "Make sure the repository has the secrets TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID (Settings > Secrets and variables > Actions)."
      say "Next: in the admin panel open 'Telegram & Bale channels' and press 'Switch on' for Telegram."
      say "Backup of the previous settings: $backup"
      exit 0
    fi
    install -m 600 "$backup" "$ENV_FILE"
    restart_app || true
    fail "the app did not come back healthy; the previous .env was restored."
  fi
fi

say "Before you start: create the bot with @BotFather in $NAME, and add it to the store's channel as an admin that may post messages."
read -r -s -p "Paste the bot token (hidden), then Enter: " token
printf '\n'
token="$(printf '%s' "$token" | tr -d '[:space:]')"
[[ "$token" =~ ^[0-9]{3,20}:[A-Za-z0-9_-]{20,100}$ ]] || fail "that doesn't look like a bot token (digits, a colon, then letters). Nothing was changed."

read -r -p "The channel: its @username (like @clicksp), or its numeric id: " chat
chat="$(printf '%s' "$chat" | tr -d '[:space:]')"
[[ "$chat" =~ ^(@[A-Za-z][A-Za-z0-9_]{3,63}|-?[0-9]{3,20})$ ]] || fail "use @username or the numeric id (like -1001234567890). Nothing was changed."

base="$DEFAULT_BASE"
if [[ "$messenger" == telegram ]]; then
  current="$(env_get TELEGRAM_API_BASE)"
  say "Telegram's address: Enter keeps ${current:-$DEFAULT_BASE}. If this server can't reach api.telegram.org, type the https address of your relay abroad."
  read -r -p "Address: " typed
  typed="$(printf '%s' "$typed" | tr -d '[:space:]')"
  base="${typed:-${current:-$DEFAULT_BASE}}"
  base="${base%/}"
  [[ "$base" =~ ^https://[A-Za-z0-9.-]+(:[0-9]+)?(/[A-Za-z0-9._~/-]*)?$ ]] || fail "the address must start with https://. Nothing was changed."
fi

say "Checking the bot with $NAME ($base)..."
me="$(bot_call "$base" "$token" getMe)" || fail "could not reach $base from this server (no route or timeout). Nothing was changed. Details: ${me:0:200}"
[[ "$me" == *'"ok":true'* ]] || fail "$NAME refused the token: ${me:0:200}. Nothing was changed."
bot="$(printf '%s' "$me" | grep -oE '"username"[[:space:]]*:[[:space:]]*"[^"]*"' | head -1 | sed -E 's/.*"([^"]*)"$/\1/' || true)"
say "Token works: bot @${bot:-?}."

say "Checking that the bot can see $chat..."
query="?chat_id=$(printf '%s' "$chat" | sed 's/@/%40/')"
info="$(bot_call "$base" "$token" getChat "$query")" || fail "could not reach $base. Nothing was changed."
[[ "$info" == *'"ok":true'* ]] || fail "$NAME says the bot can't see $chat: ${info:0:200}. Add the bot to the channel as an admin and run this again. Nothing was changed."
say "The bot sees the channel."

backup="$(backup_env)"
declare -A NEW_VALUES=(["${PREFIX}_BOT_TOKEN"]="$token" ["${PREFIX}_CHAT_ID"]="$chat")
[[ "$messenger" == telegram ]] && NEW_VALUES[TELEGRAM_API_BASE]="$base" && NEW_VALUES[TELEGRAM_VIA]="direct"
env_write
unset token NEW_VALUES

if restart_app; then
  say "DONE: the $NAME bot is set up for $chat."
  say "Next: in the admin panel open 'Telegram & Bale channels' and press 'Switch on' for $NAME."
  say "Backup of the previous settings: $backup"
else
  install -m 600 "$backup" "$ENV_FILE"
  restart_app || true
  fail "the app did not come back healthy; the previous .env was restored."
fi
