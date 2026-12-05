cask "gitos" do
  version "0.1.3"
  sha256 "402d0cdc80dade6052ea3fbcc62c7e818c95472ee9c072a189dc498a9e4a8289"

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
