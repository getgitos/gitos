module Sprints
  class Index < ApplicationService
    def initialize(user:, project_id:, state: nil)
      @user = user
      @project_id = project_id
      @state = state
    end

    def call
      scope = Access.project!(@user, @project_id).sprints.order(Arel.sql("starts_on DESC NULLS LAST"), id: :desc)
      @state.present? ? scope.where(state: @state) : scope
    end
  end
end
