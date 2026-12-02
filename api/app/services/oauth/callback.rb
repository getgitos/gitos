module Oauth
  # Vuelta del proveedor: intercambia el código y deja el token cifrado para el dispositivo.
  class Callback < ApplicationService
    def initialize(provider:, state:, code:, error: nil)
      @provider = provider.to_s
      @state = state.to_s
      @code = code.to_s
      @error = error.presence
    end

    def call
      raise Errors::BadRequest.new("Missing state") if @state.empty?

      handoff = OauthHandoff.live.find_by!(state: @state, provider: @provider, status: "pending")
      if @error || @code.empty?
        handoff.update!(status: "error", error: @error || "Authorization was cancelled")
        raise Errors::BadRequest.new(handoff.error, code: "oauth_denied")
      end

      begin
        handoff.store_tokens!(OauthProviders.exchange_code(@provider, @code))
      rescue Errors::BadRequest => e
        handoff.update!(status: "error", error: e.message)
        raise
      end
      handoff
    end
  end
end
