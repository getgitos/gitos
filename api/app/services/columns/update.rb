module Columns
  class Update < ApplicationService
    def initialize(user:, id:, params:)
      @user = user
      @id = id
      @params = attrs(params).slice(:name, :git_state, :wip_limit)
    end

    def call
      column = Access.project_child!(@user, Column, @id)
      authorize!(@user, column.project.organization_id, "project.manage")
      column.update!(@params)
      column
    end
  end
end
