class Organization < ApplicationRecord
  has_many :memberships
  has_many :users, through: :memberships
  has_many :invitations
  has_many :projects
  has_many :activities

  validates :name, presence: true, length: { maximum: 120 }
  validates :slug, presence: true, uniqueness: true
end
