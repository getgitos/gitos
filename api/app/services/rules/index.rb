module Rules
  class Index < ApplicationService
    def initialize(user:, project_id:)
      @user = user
      @project_id = project_id
    end

    def call = Access.project!(@user, @project_id).rules.order(:id)
  end
end
