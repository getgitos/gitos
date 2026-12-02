module Sprints
  class Show < ApplicationService
    def initialize(user:, id:)
      @user = user
      @id = id
    end

    def call = Access.project_child!(@user, Sprint, @id)
  end
end
