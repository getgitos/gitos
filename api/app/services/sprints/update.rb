module Sprints
  class Update < ApplicationService
    def initialize(user:, id:, params:)
      @user = user
      @id = id
      @params = attrs(params).slice(*Create::FIELDS)
    end

    def call
      sprint = Access.project_child!(@user, Sprint, @id)
      project = sprint.project
      authorize!(@user, project.organization_id, "sprint.manage")
      transaction do
        sprint.update!(@params)
        if sprint.saved_change_to_state?
          record(action: "sprint.#{sprint.state == 'active' ? 'started' : sprint.state}", organization: project.organization_id, actor: @user, subject: sprint, project:, data: { name: sprint.name, from: sprint.state_before_last_save, to: sprint.state })
        end
      end
      sprint
    end
  end
end
