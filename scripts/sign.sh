#!/usr/bin/env bash
# Sign the Firefox add-on with addons.mozilla.org, "unlisted" channel:
# Mozilla signs the .xpi but nothing is published on the store.
#
# Needs WEB_EXT_API_KEY and WEB_EXT_API_SECRET (https://addons.mozilla.org/developers/addon/api/key/).
# Output: dist/improved-attendance-<version>.xpi
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/extension"
DIST="$ROOT/dist"
VERSION="$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "$SRC/manifest.json" | head -n1)"
OUT="$DIST/improved-attendance-$VERSION.xpi"

: "${WEB_EXT_API_KEY:?set WEB_EXT_API_KEY (AMO JWT issuer)}"
: "${WEB_EXT_API_SECRET:?set WEB_EXT_API_SECRET (AMO JWT secret)}"

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

npx --yes web-ext@10 sign \
  --source-dir "$SRC" \
  --artifacts-dir "$TMP" \
  --channel unlisted \
  --approval-timeout 1800000

XPI="$(find "$TMP" -name '*.xpi' -print -quit)"
[ -n "$XPI" ] || { echo "no signed .xpi produced" >&2; exit 1; }

mkdir -p "$DIST"
mv "$XPI" "$OUT"
echo "signed $OUT"
