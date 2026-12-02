module Me
  class Show < ApplicationService
    def initialize(user:)
      @user = user
    end

    def call = @user
  end
end
