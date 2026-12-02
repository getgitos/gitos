module Oauth
  # El dispositivo consulta su traspaso: pending, error o ready (entrega el token y lo borra).
  class Pickup < ApplicationService
    def initialize(user:, id:)
      @user = user
      @id = id
    end

    def call
      handoff = @user.oauth_handoffs.find(@id)
      if handoff.expired?
        handoff.destroy!
        raise Errors::NotFound.new("This login expired, start again", code: "oauth_expired")
      end

      case handoff.status
      when "pending" then { status: "pending", provider: handoff.provider }
      when "error"
        handoff.destroy!
        { status: "error", provider: handoff.provider, error: handoff.error }
      else
        tokens = handoff.tokens
        handoff.destroy!
        { status: "ready", provider: handoff.provider, **tokens.symbolize_keys }
      end
    end
  end
end
