module Sprints
  class Destroy < ApplicationService
    def initialize(user:, id:)
      @user = user
      @id = id
    end

    def call
      sprint = Access.project_child!(@user, Sprint, @id)
      project = sprint.project
      authorize!(@user, project.organization_id, "sprint.manage")
      transaction do
        sprint.destroy!
        record(action: "sprint.deleted", organization: project.organization_id, actor: @user, subject: sprint, project:, data: { name: sprint.name })
      end
      true
    end
  end
end
