module Memberships
  class Index < ApplicationService
    def initialize(user:, organization_id:)
      @user = user
      @organization_id = organization_id
    end

    def call
      org = Access.organization!(@user, @organization_id)
      org.memberships.includes(:user).joins(:user).order("users.name", :id)
    end
  end
end
