#!/bin/bash
# Firma, notariza y engrapa el DMG de Mac, y corrige su sha512/size en release/latest-mac.yml.
# electron-builder ya firma y notariza la app (Gitos.app y el zip del actualizador); el DMG
# queda sin firma y Gatekeeper lo marca al abrirlo desde internet.
#
#   APPLE_KEYCHAIN_PROFILE=gitos-notary npx electron-builder --mac --publish never
#   desktop/scripts/notarize-dmg.sh
#   desktop/scripts/manifests.sh && desktop/scripts/publish-r2.sh release ...
#
# Requiere en el llavero: la identidad «Developer ID Application: nicolas cuevas (V9B7LMH26A)»
# (llave en ~/.gitos-release/devid) y el perfil de notarytool gitos-notary.
set -euo pipefail
cd "$(dirname "$0")/.."
V=$(node -p "require('./package.json').version")
DMG=release/Gitos-$V-arm64-mac.dmg
[ -f "$DMG" ] || { echo "Falta $DMG"; exit 1; }
codesign --force --sign "Developer ID Application: nicolas cuevas (V9B7LMH26A)" --timestamp "$DMG"
xcrun notarytool submit "$DMG" --keychain-profile gitos-notary --wait
xcrun stapler staple "$DMG"
spctl -a -t open --context context:primary-signature "$DMG"
rm -f "$DMG.blockmap"  # quedó desfasado al firmar; el actualizador usa el zip
SHA=$(openssl dgst -sha512 -binary "$DMG" | base64)
SZ=$(stat -f%z "$DMG")
node -e '
  const fs = require("fs"); const [f, name, sha, size] = process.argv.slice(1)
  const s = fs.readFileSync(f, "utf8").replace(
    new RegExp("(url: " + name.replace(/\./g, "\\.") + "\\n\\s+sha512: )\\S+(\\n\\s+size: )\\d+"),
    (_, a, b) => a + sha + b + size)
  fs.writeFileSync(f, s)
' release/latest-mac.yml "$(basename "$DMG")" "$SHA" "$SZ"
echo "DMG notarizado: $DMG"
