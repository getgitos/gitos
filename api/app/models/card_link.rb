class CardLink < ApplicationRecord
  KINDS = %w[branch pull_request commit issue deployment].freeze

  belongs_to :card

  enum :kind, KINDS.index_with(&:itself), prefix: true, validate: true

  validates :identity, presence: true, uniqueness: { scope: :card_id, message: "link already exists for this card" }
  validates :ref, presence: true, if: -> { kind_branch? || kind_commit? || kind_deployment? }
  validates :number, presence: true, if: -> { kind_pull_request? }
  validates :provider, inclusion: { in: Repository::PROVIDERS }, allow_nil: true
end
