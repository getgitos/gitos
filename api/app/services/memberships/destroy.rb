module Memberships
  # Removes a member. Any member may remove themselves (leave), except the last owner.
  class Destroy < ApplicationService
    def initialize(user:, organization_id:, id:)
      @user = user
      @organization_id = organization_id
      @id = id
    end

    def call
      org = Access.organization!(@user, @organization_id)
      membership = org.memberships.find(@id)
      unless membership.user_id == @user.id
        actor = authorize!(@user, org, "members.manage")
        RoleGuard.check_target!(actor, membership)
      end
      RoleGuard.check_last_owner!(membership)

      transaction do
        membership.destroy!
        record(action: "member.removed", organization: org, actor: @user, subject: membership, data: { user_id: membership.user_id, role: membership.role })
      end
      true
    end
  end
end
