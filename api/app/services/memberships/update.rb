module Memberships
  class Update < ApplicationService
    def initialize(user:, organization_id:, id:, params:)
      @user = user
      @organization_id = organization_id
      @id = id
      @params = attrs(params)
    end

    def call
      org = Access.organization!(@user, @organization_id)
      actor = authorize!(@user, org, "members.manage")
      membership = org.memberships.find(@id)
      role = @params[:role].to_s
      RoleGuard.check_target!(actor, membership)
      RoleGuard.check_grant!(actor, role)
      RoleGuard.check_last_owner!(membership, new_role: role)

      transaction do
        from = membership.role
        membership.update!(role:)
        record(action: "member.role_changed", organization: org, actor: @user, subject: membership, data: { user_id: membership.user_id, from:, to: role })
      end
      membership
    end
  end
end
