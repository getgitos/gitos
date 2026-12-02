module Memberships
  # Adds a member by email. If no user has that email yet, creates (or refreshes)
  # a pending Invitation and returns it instead.
  class Create < ApplicationService
    def initialize(user:, organization_id:, params:)
      @user = user
      @organization_id = organization_id
      @params = attrs(params)
    end

    def call
      org = Access.organization!(@user, @organization_id)
      actor = authorize!(@user, org, "members.manage")
      role = @params[:role].presence || "developer"
      RoleGuard.check_grant!(actor, role)
      email = @params[:email].to_s.strip.downcase
      invalid!(:email, "is invalid") unless email.match?(URI::MailTo::EMAIL_REGEXP)

      transaction do
        if (invitee = User.find_by(email:))
          add_member(org, invitee, role)
        else
          invite(org, email, role)
        end
      end
    end

    private

    def add_member(org, invitee, role)
      raise Errors::Validation.new("User is already a member", code: "already_member") if org.memberships.exists?(user_id: invitee.id)

      membership = org.memberships.create!(user: invitee, role:)
      record(action: "member.added", organization: org, actor: @user, subject: membership, data: { user_id: invitee.id, email: invitee.email, role: })
      { type: "membership", membership: }
    end

    def invite(org, email, role)
      invitation = org.invitations.pending.find_by(email:) || org.invitations.new(email:)
      invitation.update!(role:, invited_by: @user, token: SecureRandom.urlsafe_base64(24), expires_at: 14.days.from_now)
      record(action: "member.invited", organization: org, actor: @user, subject: invitation, data: { email:, role: })
      { type: "invitation", invitation: }
    end
  end
end
