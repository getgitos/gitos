module Oauth
  # Renueva un token de Bitbucket (expiran a las 2 h). No guarda nada.
  class Refresh < ApplicationService
    def initialize(provider:, refresh_token:)
      @provider = provider.to_s
      @refresh_token = refresh_token.to_s
    end

    def call
      raise Errors::BadRequest.new("Only Bitbucket tokens can be refreshed") unless @provider == "bitbucket"

      invalid!(:refresh_token, "is required") if @refresh_token.empty?
      OauthProviders.refresh(@provider, @refresh_token)
    end
  end
end
