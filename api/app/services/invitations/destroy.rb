module Invitations
  class Destroy < ApplicationService
    def initialize(user:, id:)
      @user = user
      @id = id
    end

    def call
      invitation = Invitation.where(organization_id: Access.organization_ids(@user)).find_by(id: @id) || raise(Errors::NotFound.new("Invitation not found"))
      authorize!(@user, invitation.organization_id, "members.manage")
      transaction do
        invitation.destroy!
        record(action: "member.invitation_revoked", organization: invitation.organization_id, actor: @user, subject: invitation, data: { email: invitation.email })
      end
      true
    end
  end
end
