#!/bin/bash
# Anuncia una versión móvil nueva: actualiza https://downloads.getgitos.com/mobile.json, que la
# app de iOS/Android lee para mostrar «Hay una versión nueva de Gitos» (app/src/UpdateNotice.tsx).
#
#   desktop/scripts/mobile-version.sh android 0.1.1     # la llama publish-r2.sh al subir el APK
#   desktop/scripts/mobile-version.sh ios 0.1.1         # correr cuando Apple ya la publicó
#   desktop/scripts/mobile-version.sh ios 0.1.1 <url>   # con otro enlace
#
# En iOS, anunciarla solo cuando la versión ya esté a la venta en App Store: si no, el aviso
# lleva a una ficha que todavía tiene la versión anterior.
set -euo pipefail
source ~/.gitos-release/r2.env
export AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_DEFAULT_REGION

P=${1:?plataforma: ios | android}
V=${2:?versión, p. ej. 0.1.1}
case "$P" in
  ios) URL=${3:-https://apps.apple.com/app/id6843182199} ;;
  android) URL=${3:-https://downloads.getgitos.com/android/Gitos.apk} ;;
  *) echo "plataforma: ios | android" >&2; exit 1 ;;
esac
[[ "$V" =~ ^[0-9]+(\.[0-9]+)*$ ]] || { echo "versión inválida: $V" >&2; exit 1; }

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
curl -fsS "https://downloads.getgitos.com/mobile.json?t=$(date +%s)" -o "$TMP/old.json" 2>/dev/null || echo '{}' > "$TMP/old.json"
node -e '
  const fs = require("fs")
  const [old, p, v, url, out] = process.argv.slice(1)
  let m = {}
  try { m = JSON.parse(fs.readFileSync(old, "utf8")) } catch {}
  m[p] = { version: v, url }
  fs.writeFileSync(out, JSON.stringify(m, null, 2) + "\n")
' "$TMP/old.json" "$P" "$V" "$URL" "$TMP/mobile.json"

aws s3 --endpoint-url "$R2_ENDPOINT" cp "$TMP/mobile.json" "s3://$R2_BUCKET/mobile.json" \
  --only-show-errors --content-type application/json --cache-control no-cache
echo "mobile.json →"; cat "$TMP/mobile.json"
