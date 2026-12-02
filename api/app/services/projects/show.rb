module Projects
  class Show < ApplicationService
    def initialize(user:, id:)
      @user = user
      @id = id
    end

    def call = Access.project!(@user, @id)
  end
end
