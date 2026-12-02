class Project < ApplicationRecord
  belongs_to :organization
  has_many :repositories
  has_many :columns, -> { order(:position, :id) }
  has_many :cards
  has_many :sprints
  has_many :rules

  normalizes :key, with: ->(key) { key.to_s.strip.upcase }

  validates :name, presence: true, length: { maximum: 120 }
  validates :key, presence: true, format: { with: /\A[A-Z][A-Z0-9]{1,9}\z/, message: "must be 2-10 uppercase letters/digits, starting with a letter" }
  validates :key, uniqueness: { scope: :organization_id }
  validates :color, format: { with: /\A#(?:\h{3}|\h{6})\z/ }, allow_blank: true
end
