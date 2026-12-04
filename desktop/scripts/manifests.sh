#!/bin/bash
# Genera los manifiestos de Homebrew (cask) y winget para la versión actual, con el sha256
# de los instaladores en desktop/release. Corre después del build y antes de publish-r2.sh.
#   packaging/homebrew/Casks/gitos.rb          → tap propio (p. ej. ncaves/homebrew-gitos)
#   packaging/winget/manifests/g/Gitos/Gitos/<v>/   → PR a microsoft/winget-pkgs
set -euo pipefail
cd "$(dirname "$0")/.."
V=$(node -p "require('./package.json').version")
R=release
OUT=../packaging
DL=https://downloads.getgitos.com/desktop
sha() { shasum -a 256 "$1" | cut -d' ' -f1; }

DMG_ARM=$R/Gitos-$V-arm64-mac.dmg
EXE=$R/Gitos-Setup-$V.exe
[ -f "$DMG_ARM" ] && [ -f "$EXE" ] || { echo "Faltan $DMG_ARM o $EXE"; exit 1; }

mkdir -p $OUT/homebrew/Casks
cat > $OUT/homebrew/Casks/gitos.rb <<RB
cask "gitos" do
  version "$V"
  sha256 "$(sha "$DMG_ARM")"

  url "$DL/Gitos-#{version}-arm64-mac.dmg"
  name "Gitos"
  desc "Git client with boards for desktop and mobile"
  homepage "https://getgitos.com/"

  livecheck do
    url "$DL/latest-mac.yml"
    strategy :electron_builder
  end

  auto_updates true
  depends_on arch: :arm64
  depends_on macos: ">= :big_sur"

  app "Gitos.app"

  zap trash: [
    "~/Library/Application Support/Gitos",
    "~/Library/Preferences/dev.gitos.app.plist",
    "~/Library/Saved Application State/dev.gitos.app.savedState",
  ]
end
RB

W=$OUT/winget/manifests/g/Gitos/Gitos/$V
mkdir -p $W
cat > $W/Gitos.Gitos.yaml <<Y
# yaml-language-server: \$schema=https://aka.ms/winget-manifest.version.1.9.0.schema.json
PackageIdentifier: Gitos.Gitos
PackageVersion: $V
DefaultLocale: en-US
ManifestType: version
ManifestVersion: 1.9.0
Y
cat > $W/Gitos.Gitos.installer.yaml <<Y
# yaml-language-server: \$schema=https://aka.ms/winget-manifest.installer.1.9.0.schema.json
PackageIdentifier: Gitos.Gitos
PackageVersion: $V
InstallerType: nullsoft
Scope: user
InstallModes:
  - silent
  - silentWithProgress
UpgradeBehavior: install
ReleaseDate: $(date +%Y-%m-%d)
Installers:
  - Architecture: x64
    InstallerUrl: $DL/Gitos-Setup-$V.exe
    InstallerSha256: $(sha "$EXE" | tr a-f A-F)
  - Architecture: arm64
    InstallerUrl: $DL/Gitos-Setup-$V.exe
    InstallerSha256: $(sha "$EXE" | tr a-f A-F)
ManifestType: installer
ManifestVersion: 1.9.0
Y
cat > $W/Gitos.Gitos.locale.en-US.yaml <<Y
# yaml-language-server: \$schema=https://aka.ms/winget-manifest.defaultLocale.1.9.0.schema.json
PackageIdentifier: Gitos.Gitos
PackageVersion: $V
PackageLocale: en-US
Publisher: Gitos
PublisherUrl: https://getgitos.com/
PrivacyUrl: https://getgitos.com/privacy
PackageName: Gitos
PackageUrl: https://getgitos.com/
License: Proprietary
ShortDescription: Git client with boards for desktop and mobile.
Description: Gitos is a Git client for GitHub, Bitbucket and any Git server, with history, hunk staging, interactive rebase, pull requests and team boards linked to your branches.
Moniker: gitos
Tags:
  - git
  - github
  - bitbucket
  - version-control
ManifestType: defaultLocale
ManifestVersion: 1.9.0
Y
echo "Manifiestos $V en $OUT"
