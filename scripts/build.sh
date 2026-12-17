#!/usr/bin/env bash
# Package the extension into a zip that works for both Firefox and Chromium.
# Usage: ./scripts/build.sh   ->  dist/improved-attendance-<version>.zip
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/extension"
DIST="$ROOT/dist"

VERSION="$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "$SRC/manifest.json" | head -n1)"
OUT="$DIST/improved-attendance-$VERSION.zip"

mkdir -p "$DIST"
rm -f "$OUT"
(cd "$SRC" && zip -qr -X "$OUT" . -x '.*' -x '*/.*')
echo "built $OUT"
