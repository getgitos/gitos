cask "gitos" do
  version "0.1.2"
  sha256 "b7f06b43b99fb816a2057232e4fdee6e69289b21f95a5d12220113f02cd35277"

  url "https://downloads.getgitos.com/desktop/Gitos-#{version}-arm64-mac.dmg"
  name "Gitos"
  desc "Git client with boards for desktop and mobile"
  homepage "https://getgitos.com/"

  livecheck do
    url "https://downloads.getgitos.com/desktop/latest-mac.yml"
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
