module Organizations
  class Index < ApplicationService
    def initialize(user:)
      @user = user
    end

    def call = Scope.for(@user).order(:name, :id)
  end
end
