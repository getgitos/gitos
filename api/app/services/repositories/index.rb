module Repositories
  class Index < ApplicationService
    def initialize(user:, project_id:)
      @user = user
      @project_id = project_id
    end

    def call = Access.project!(@user, @project_id).repositories.order(:full_name, :id)
  end
end
