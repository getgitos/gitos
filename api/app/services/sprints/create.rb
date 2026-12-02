module Sprints
  class Create < ApplicationService
    FIELDS = %i[name goal starts_on ends_on state].freeze

    def initialize(user:, project_id:, params:)
      @user = user
      @project_id = project_id
      @params = attrs(params).slice(*FIELDS)
    end

    def call
      project = Access.project!(@user, @project_id)
      authorize!(@user, project.organization_id, "sprint.manage")
      transaction do
        sprint = project.sprints.create!(@params)
        record(action: "sprint.created", organization: project.organization_id, actor: @user, subject: sprint, project:, data: { name: sprint.name })
        sprint
      end
    end
  end
end
