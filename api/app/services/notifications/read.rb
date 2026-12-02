module Notifications
  class Read < ApplicationService
    def initialize(user:, id:)
      @user = user
      @id = id
    end

    def call
      notification = @user.notifications.find_by(id: @id) || raise(Errors::NotFound.new("Notification not found"))
      notification.update!(read_at: Time.current) unless notification.read_at
      notification
    end
  end
end
