module Rules
  class Update < ApplicationService
    def initialize(user:, id:, params:)
      @user = user
      @id = id
      @params = attrs(params).slice(*Create::FIELDS)
    end

    def call
      rule = Access.project_child!(@user, Rule, @id)
      project = rule.project
      authorize!(@user, project.organization_id, "rule.manage")
      if @params.key?(:column_id) && !project.columns.exists?(id: @params[:column_id])
        invalid!(:column_id, "must be a column of this project")
      end
      rule.update!(@params)
      rule
    end
  end
end
