module Projects
  class Index < ApplicationService
    def initialize(user:, organization_id:)
      @user = user
      @organization_id = organization_id
    end

    def call
      org = Access.organization!(@user, @organization_id)
      org.projects.order(:name, :id)
    end
  end
end
