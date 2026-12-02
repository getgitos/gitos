module Api
  module V1
    class NotificationsController < BaseController
      def index
        result = Notifications::Index.call(user: current_user, unread: params[:unread])
        return render_error(result.error) if result.failure?

        response.headers["X-Unread-Count"] = result.value[:unread_count].to_s
        render_page(result, NotificationBlueprint, scope: result.value[:scope])
      end

      def read
        render_result(Notifications::Read.call(user: current_user, id: params[:id])) { |n| NotificationBlueprint.render_as_hash(n) }
      end

      def read_all
        render_result(Notifications::ReadAll.call(user: current_user))
      end
    end
  end
end
