module Rules
  class Destroy < ApplicationService
    def initialize(user:, id:)
      @user = user
      @id = id
    end

    def call
      rule = Access.project_child!(@user, Rule, @id)
      authorize!(@user, rule.project.organization_id, "rule.manage")
      rule.destroy!
      true
    end
  end
end
