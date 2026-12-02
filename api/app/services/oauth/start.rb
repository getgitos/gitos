module Oauth
  # Crea un traspaso pendiente y devuelve la URL de autorización del proveedor.
  class Start < ApplicationService
    def initialize(user:, provider:)
      @user = user
      @provider = provider.to_s
    end

    def call
      OauthProviders.config!(@provider)
      OauthHandoff.expired.delete_all
      handoff = @user.oauth_handoffs.create!(provider: @provider, state: SecureRandom.urlsafe_base64(32), expires_at: OauthHandoff::TTL.from_now)
      { id: handoff.id, authorize_url: OauthProviders.authorize_url(@provider, handoff.state), expires_at: handoff.expires_at }
    end
  end
end
