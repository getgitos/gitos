module Invitations
  # The logged-in user accepts an invitation addressed to their email.
  class Accept < ApplicationService
    def initialize(user:, token:)
      @user = user
      @token = token
    end

    def call
      invitation = Invitation.pending.find_by(token: @token.to_s) || raise(Errors::NotFound.new("Invitation not found or expired"))
      unless invitation.email.casecmp?(@user.email)
        raise Errors::Forbidden.new("This invitation was sent to another email address", code: "email_mismatch")
      end

      transaction do
        membership = Membership.find_or_create_by!(organization_id: invitation.organization_id, user_id: @user.id) { |m| m.role = invitation.role }
        invitation.update!(accepted_at: Time.current)
        record(action: "member.joined", organization: invitation.organization_id, actor: @user, subject: membership, data: { invitation_id: invitation.id, role: membership.role })
        membership
      end
    end
  end
end
