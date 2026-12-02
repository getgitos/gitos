module Invitations
  class Index < ApplicationService
    def initialize(user:, organization_id:)
      @user = user
      @organization_id = organization_id
    end

    def call
      org = Access.organization!(@user, @organization_id)
      authorize!(@user, org, "members.manage")
      org.invitations.pending.includes(:invited_by).order(created_at: :desc)
    end
  end
end
