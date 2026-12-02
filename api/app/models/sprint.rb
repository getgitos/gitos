class Sprint < ApplicationRecord
  STATES = %w[planned active closed].freeze

  belongs_to :project
  has_many :cards

  enum :state, STATES.index_with(&:itself), prefix: true, validate: true

  validates :name, presence: true, length: { maximum: 120 }
  validates :ends_on, comparison: { greater_than_or_equal_to: :starts_on }, if: -> { starts_on && ends_on }
end
