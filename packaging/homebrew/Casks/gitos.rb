cask "gitos" do
  version "0.1.0"
  sha256 "170d101b6dc31f4e5c515edff41458ac7cb9fcc0179f69e8d7c9b97dac59523b"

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
