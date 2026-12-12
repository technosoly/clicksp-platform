#!/usr/bin/env bash
# Rebuilds public/fonts/clicksp-emoji.woff2: the Twemoji colour font cut down
# to the emojis in src/lib/rich-text/emoji.ts (about 16 KB instead of 470 KB).
# Run after changing that list. Needs node, npm and Python with fonttools and
# brotli (pip install fonttools brotli).
set -euo pipefail
repo="$(cd "$(dirname "$0")/../.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

(cd "$work" && npm pack twemoji-colr-font@15.0.3 --silent >/dev/null && tar xzf twemoji-colr-font-15.0.3.tgz)

unicodes="$(node -e '
const src = require("fs").readFileSync(process.argv[1], "utf8");
const list = src.slice(src.indexOf("["), src.indexOf("] as const"));
const cps = new Set([0xfe0f]);
for (const m of list.matchAll(/"([^"]+)"/g)) for (const ch of m[1]) cps.add(ch.codePointAt(0));
console.log([...cps].sort((a, b) => a - b).map((c) => "U+" + c.toString(16).toUpperCase()).join(","));
' "$repo/src/lib/rich-text/emoji.ts")"

pyftsubset "$work/package/twemoji.woff2" --unicodes="$unicodes" --layout-features='*' --name-IDs='*' \
  --notdef-outline --flavor=woff2 --output-file="$repo/public/fonts/clicksp-emoji.woff2"
echo "Wrote public/fonts/clicksp-emoji.woff2 ($(wc -c <"$repo/public/fonts/clicksp-emoji.woff2") bytes)"
echo "Update the unicode-range in app/globals.css to:"
echo "$unicodes"
