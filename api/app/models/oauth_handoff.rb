# Ver la migración: el token vive aquí cifrado solo hasta que el dispositivo lo retira.
class OauthHandoff < ApplicationRecord
  TTL = 10.minutes
  STATUSES = %w[pending ready error].freeze

  belongs_to :user

  validates :provider, inclusion: { in: OauthProviders::IDS }
  validates :status, inclusion: { in: STATUSES }

  scope :live, -> { where(expires_at: Time.current..) }
  scope :expired, -> { where(expires_at: ...Time.current) }

  def expired? = expires_at <= Time.current

  def store_tokens!(tokens)
    update!(status: "ready", payload: self.class.encryptor.encrypt_and_sign(tokens.to_json))
  end

  def tokens
    payload && JSON.parse(self.class.encryptor.decrypt_and_verify(payload))
  end

  def self.encryptor
    @encryptor ||= ActiveSupport::MessageEncryptor.new(Rails.application.key_generator.generate_key("gitos oauth handoff", 32))
  end
end
