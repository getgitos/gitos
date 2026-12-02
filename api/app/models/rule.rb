class Rule < ApplicationRecord
  TRIGGERS = %w[branch_created commit_pushed pr_opened pr_approved pr_merged deployed].freeze

  belongs_to :project
  belongs_to :column

  enum :trigger, TRIGGERS.index_with(&:itself), prefix: true, validate: true
end
