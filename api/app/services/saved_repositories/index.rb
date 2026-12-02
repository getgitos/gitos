module SavedRepositories
  class Index < ApplicationService
    def initialize(user:)
      @user = user
    end

    def call = @user.saved_repositories.order(updated_at: :desc)
  end
end
