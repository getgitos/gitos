class User < ApplicationRecord
  has_secure_password

  has_many :api_tokens
  has_many :memberships
  has_many :organizations, through: :memberships
  has_many :notifications
  has_many :saved_repositories
  has_many :oauth_handoffs

  normalizes :email, with: ->(email) { email.to_s.strip.downcase }

  validates :name, presence: true, length: { maximum: 120 }
  validates :email, presence: true, format: { with: URI::MailTo::EMAIL_REGEXP }
  validates :email, uniqueness: { case_sensitive: false }
  validates :password, length: { minimum: 8 }, allow_nil: true
end
