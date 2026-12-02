module Organizations
  class Show < ApplicationService
    def initialize(user:, id:)
      @user = user
      @id = id
    end

    def call
      Scope.for(@user).find_by(id: @id) || raise(Errors::NotFound.new("Organization not found"))
    end
  end
end
