module Cards
  class Show < ApplicationService
    def initialize(user:, id:)
      @user = user
      @id = id
    end

    def call = Access.card!(@user, @id)
  end
end
