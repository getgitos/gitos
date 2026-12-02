module Auth
  # Issues and resolves opaque Bearer tokens. Only a SHA256 digest is stored.
  module Tokens
    TTL = 90.days

    module_function

    def digest(raw) = Digest::SHA256.hexdigest(raw.to_s)

    def issue!(user, user_agent: nil)
      raw = SecureRandom.urlsafe_base64(32)
      user.api_tokens.create!(token_digest: digest(raw), user_agent: user_agent.to_s.first(255).presence, expires_at: TTL.from_now)
      raw
    end

    def find(raw)
      return if raw.blank?

      token = ApiToken.includes(:user).find_by(token_digest: digest(raw))
      return if token.nil? || (token.expires_at && token.expires_at.past?)

      token.update_column(:last_used_at, Time.current) if token.last_used_at.nil? || token.last_used_at < 1.minute.ago
      token
    end
  end
end
