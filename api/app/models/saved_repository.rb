class SavedRepository < ApplicationRecord
  PROVIDERS = %w[github bitbucket gitlab].freeze
  # https://host/…, ssh://…, o git@host:owner/repo
  URL_FORMAT = %r{\A(https://[^\s@/]+/\S+|ssh://\S+|git@[\w.-]+:\S+)\z}

  belongs_to :user

  normalizes :clone_url, with: ->(url) { url.to_s.strip.delete_suffix("/") }

  validates :clone_url, presence: true, length: { maximum: 500 }, format: { with: URL_FORMAT, message: "must be an https, ssh or git@ URL without credentials" }
  validates :clone_url, uniqueness: { scope: :user_id }
  validates :name, presence: true, length: { maximum: 200 }
  validates :provider, inclusion: { in: PROVIDERS }, allow_nil: true
end
