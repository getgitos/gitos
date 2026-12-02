module Columns
  class Create < ApplicationService
    FIELDS = %i[name position git_state wip_limit].freeze

    def initialize(user:, project_id:, params:)
      @user = user
      @project_id = project_id
      @params = attrs(params).slice(*FIELDS)
    end

    def call
      project = Access.project!(@user, @project_id)
      authorize!(@user, project.organization_id, "project.manage")
      transaction do
        position = @params[:position].presence&.to_i
        if position
          project.columns.where("position >= ?", position).update_all("position = position + 1")
        else
          position = (project.columns.maximum(:position) || -1) + 1
        end
        column = project.columns.create!(@params.merge(position:))
        record(action: "column.created", organization: project.organization_id, actor: @user, subject: column, project:, data: { name: column.name })
        column
      end
    end
  end
end
