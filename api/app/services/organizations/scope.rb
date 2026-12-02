module Organizations
  # The user's organizations, each with the user's role as `current_role`.
  module Scope
    module_function

    def for(user)
      Organization.joins(:memberships).where(memberships: { user_id: user.id })
        .select("organizations.*, memberships.role AS current_role")
    end
  end
end
