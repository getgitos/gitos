class Membership < ApplicationRecord
  belongs_to :organization
  belongs_to :user

  enum :role, Permissions::ROLES.index_with(&:itself), prefix: true, validate: true

  validates :user_id, uniqueness: { scope: :organization_id }
end
