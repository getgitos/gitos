module Notifications
  class Index < ApplicationService
    def initialize(user:, unread: nil)
      @user = user
      @unread = ActiveModel::Type::Boolean.new.cast(unread)
    end

    def call
      scope = @user.notifications.includes(:actor, :card).order(created_at: :desc, id: :desc)
      scope = scope.unread if @unread
      { scope:, unread_count: @user.notifications.unread.count }
    end
  end
end
