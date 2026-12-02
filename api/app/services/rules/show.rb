module Rules
  class Show < ApplicationService
    def initialize(user:, id:)
      @user = user
      @id = id
    end

    def call = Access.project_child!(@user, Rule, @id)
  end
end
