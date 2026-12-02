class Notification < ApplicationRecord
  KINDS = %w[assigned mentioned].freeze

  belongs_to :user
  belongs_to :actor, class_name: "User", optional: true
  belongs_to :organization, optional: true
  belongs_to :card, optional: true
  belongs_to :comment, optional: true

  scope :unread, -> { where(read_at: nil) }
end
