module SavedRepositories
  class Destroy < ApplicationService
    def initialize(user:, id:)
      @user = user
      @id = id
    end

    def call
      @user.saved_repositories.find(@id).destroy!
      true
    end
  end
end
