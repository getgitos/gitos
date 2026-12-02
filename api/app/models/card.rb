class Card < ApplicationRecord
  KINDS = %w[feature bug chore spike epic].freeze
  PRIORITIES = %w[low medium high urgent].freeze

  belongs_to :project
  belongs_to :column
  belongs_to :sprint, optional: true
  belongs_to :parent, class_name: "Card", optional: true
  belongs_to :assignee, class_name: "User", optional: true
  belongs_to :reporter, class_name: "User", optional: true
  has_many :subtasks, -> { order(:position, :id) }, class_name: "Card", foreign_key: :parent_id
  has_many :links, -> { order(:id) }, class_name: "CardLink"
  has_many :comments, -> { order(:created_at, :id) }

  enum :kind, KINDS.index_with(&:itself), prefix: true, validate: true
  enum :priority, PRIORITIES.index_with(&:itself), prefix: true, validate: true

  validates :title, presence: true, length: { maximum: 255 }
  validates :estimate, numericality: { only_integer: true, greater_than_or_equal_to: 0 }, allow_nil: true
  validates :due_on, comparison: { greater_than_or_equal_to: :start_on }, if: -> { start_on && due_on }
end
