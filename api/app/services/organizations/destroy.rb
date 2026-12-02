module Organizations
  class Destroy < ApplicationService
    def initialize(user:, id:)
      @user = user
      @id = id
    end

    def call
      org = Access.organization!(@user, @id)
      authorize!(@user, org, "org.delete")
      org.destroy!
      true
    end
  end
end
