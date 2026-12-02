module Memberships
  # Rules shared by membership changes: only owners grant/revoke owner, admins
  # cannot touch roles above their own, and an org always keeps one owner.
  module RoleGuard
    module_function

    def check_grant!(actor_membership, role)
      raise Errors::Validation.new("Role is not valid", details: { role: [ "is not included in the list" ] }) unless ::Permissions::ROLES.include?(role.to_s)
      return if actor_membership.role_owner?
      return if ::Permissions.rank(role) < ::Permissions.rank(actor_membership.role)

      raise Errors::Forbidden.new("Only owners can grant the #{role} role")
    end

    def check_target!(actor_membership, target)
      return if actor_membership.role_owner?
      return if ::Permissions.rank(target.role) < ::Permissions.rank(actor_membership.role)

      raise Errors::Forbidden.new("You cannot change a member with role #{target.role}")
    end

    def check_last_owner!(target, new_role: nil)
      return unless target.role_owner? && new_role.to_s != "owner"
      return if Membership.where(organization_id: target.organization_id, role: "owner").where.not(id: target.id).exists?

      raise Errors::Validation.new("An organization needs at least one owner", code: "last_owner")
    end
  end
end
