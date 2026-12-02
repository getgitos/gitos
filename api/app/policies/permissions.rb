# Single source of truth for role -> permission mapping.
# Reading anything inside an organization only requires membership.
module Permissions
  ROLES = %w[owner admin maintainer developer viewer].freeze

  DEVELOPER = %w[card.create card.update card.move comment.create event.create].freeze
  MAINTAINER = (DEVELOPER + %w[card.delete project.create project.manage sprint.manage rule.manage]).freeze
  ADMIN = (MAINTAINER + %w[org.manage members.manage audit.read]).freeze
  OWNER = (ADMIN + %w[org.delete]).freeze

  MAP = {
    "owner" => OWNER,
    "admin" => ADMIN,
    "maintainer" => MAINTAINER,
    "developer" => DEVELOPER,
    "viewer" => [].freeze
  }.freeze

  ALL = OWNER

  module_function

  def for(role) = MAP.fetch(role.to_s, [])

  def allowed?(role, permission) = self.for(role).include?(permission.to_s)

  # Higher number = more powerful role.
  def rank(role) = ROLES.reverse.index(role.to_s) || -1
end
