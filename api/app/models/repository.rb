class Repository < ApplicationRecord
  PROVIDERS = %w[github bitbucket gitlab local].freeze

  belongs_to :project

  enum :provider, PROVIDERS.index_with(&:itself), prefix: true, validate: true

  validates :full_name, presence: true, uniqueness: { scope: %i[project_id provider] }
  validates :default_branch, presence: true
end
