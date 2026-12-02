module Rules
  class Create < ApplicationService
    FIELDS = %i[name trigger column_id enabled].freeze

    def initialize(user:, project_id:, params:)
      @user = user
      @project_id = project_id
      @params = attrs(params).slice(*FIELDS)
    end

    def call
      project = Access.project!(@user, @project_id)
      authorize!(@user, project.organization_id, "rule.manage")
      invalid!(:column_id, "must be a column of this project") unless project.columns.exists?(id: @params[:column_id])
      transaction do
        rule = project.rules.create!(@params)
        record(action: "rule.created", organization: project.organization_id, actor: @user, subject: rule, project:, data: { trigger: rule.trigger, column_id: rule.column_id })
        rule
      end
    end
  end
end
