class Column < ApplicationRecord
  GIT_STATES = %w[todo in_progress in_review ready merged deployed none].freeze

  belongs_to :project
  has_many :cards, -> { order(:position, :id) }

  enum :git_state, GIT_STATES.index_with(&:itself), prefix: true, validate: true

  validates :name, presence: true, length: { maximum: 80 }
  validates :wip_limit, numericality: { only_integer: true, greater_than: 0 }, allow_nil: true
end
