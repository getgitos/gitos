module Organizations
  class Permissions < ApplicationService
    def initialize(user:, id:)
      @user = user
      @id = id
    end

    def call
      membership = Access.membership!(@user, @id.to_i)
      { organization_id: membership.organization_id, role: membership.role, permissions: ::Permissions.for(membership.role) }
    end
  end
end
