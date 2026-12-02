module Notifications
  class ReadAll < ApplicationService
    def initialize(user:)
      @user = user
    end

    def call
      { updated: @user.notifications.unread.update_all(read_at: Time.current, updated_at: Time.current) }
    end
  end
end
