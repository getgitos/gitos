cask "gitos" do
  version "0.1.1"
  sha256 "f3c8c3207399616d904e6a9715c16f7f3cb60312e0d0f3d6f3f98467446d9ec6"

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
