#!/bin/bash
# Sube los instaladores al bucket R2 gitos-downloads (https://downloads.getgitos.com).
#
#   desktop/scripts/publish-r2.sh [carpeta de release ...]
#   ANDROID_ONLY=1 desktop/scripts/publish-r2.sh   # solo el APK y mobile.json
#
# Por defecto usa desktop/release. Pasa también la carpeta donde quedó el build de Linux
# (se hace en Docker) para subir todo junto. Credenciales en ~/.gitos-release/r2.env.
#
# Estructura en el bucket:
#   desktop/Gitos-<versión>-...            instaladores versionados (los lee electron-updater)
#   desktop/latest.yml, latest-mac.yml,
#   desktop/latest-linux*.yml              manifiestos del actualizador (sin caché)
#   desktop/latest/<nombre fijo>           copia con nombre estable para los botones del landing
#   android/Gitos-<versión>.apk, android/Gitos.apk
#   mobile.json                            versión móvil vigente (aviso en la app; ver mobile-version.sh)
set -euo pipefail
cd "$(dirname "$0")/.."
source ~/.gitos-release/r2.env
export AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_DEFAULT_REGION
S3="aws s3 --endpoint-url $R2_ENDPOINT"
B="s3://$R2_BUCKET"
V=$(node -p "require('./package.json').version")
DIRS=("${@:-release}")
[ $# -eq 0 ] && DIRS=(release)

put() { # put <archivo> <clave> [cache-control]
  local cc="${3:-public, max-age=31536000, immutable}"
  echo "  ↑ $2"
  $S3 cp "$1" "$B/$2" --only-show-errors --cache-control "$cc"
}

alias_for() { # nombre estable para el landing
  case "$1" in
    *-arm64-mac.dmg) echo Gitos-mac-arm64.dmg ;;
    *-x64-mac.dmg) echo Gitos-mac-x64.dmg ;;
    Gitos-Setup-*.exe) echo Gitos-Setup.exe ;;
    *-x64-win.zip) echo Gitos-win-x64.zip ;;
    *-arm64-win.zip) echo Gitos-win-arm64.zip ;;
    *-amd64.deb) echo Gitos-amd64.deb ;;
    *-arm64.deb) echo Gitos-arm64.deb ;;
    *-x86_64.rpm) echo Gitos-x86_64.rpm ;;
    *-aarch64.rpm) echo Gitos-aarch64.rpm ;;
    *-x86_64.AppImage) echo Gitos-x86_64.AppImage ;;
    *-x64.tar.gz) echo Gitos-linux-x64.tar.gz ;;
    *-arm64.tar.gz) echo Gitos-linux-arm64.tar.gz ;;
  esac
}

ymls=()
[ -n "${ANDROID_ONLY:-}" ] && DIRS=()
for d in ${DIRS[@]+"${DIRS[@]}"}; do
  echo "== $d"
  for f in "$d"/*; do
    n=$(basename "$f")
    [ -f "$f" ] || continue
    case "$n" in
      builder-*.yml|builder-*.yaml) continue ;;
      *.yml) ymls+=("$f"); continue ;;
    esac
    [[ "$n" == *"$V"* ]] || { echo "  · salto $n (no es la $V)"; continue; }
    put "$f" "desktop/$n"
    a=$(alias_for "$n")
    [ -n "$a" ] && put "$f" "desktop/latest/$a" "public, max-age=300"
  done
done

APK=../app/android/app/build/outputs/apk/release/app-release.apk
if [ -f "$APK" ]; then
  echo "== android"
  # El APK lleva su propia versión (versionName), no la del escritorio.
  AV=$(sed -n 's/.*versionName "\(.*\)".*/\1/p' ../app/android/app/build.gradle | head -1)
  put "$APK" "android/Gitos-$AV.apk"
  put "$APK" "android/Gitos.apk" "public, max-age=300"
  scripts/mobile-version.sh apk "$AV"  # aviso en las instaladas con el APK; Play: mobile-version.sh android al publicarse
fi
[ -n "${ANDROID_ONLY:-}" ] && exit 0

# Los manifiestos al final: así el actualizador nunca apunta a un archivo que aún no está.
echo "== manifiestos"
for f in "${ymls[@]}"; do put "$f" "desktop/$(basename "$f")" "no-cache"; done
echo "Listo: https://downloads.getgitos.com/desktop/latest/"
