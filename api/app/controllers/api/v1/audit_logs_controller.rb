module Api
  module V1
    class AuditLogsController < BaseController
      def index
        filters = params.permit(:actor_id, :project_id, :since, :until).merge(action: params[:action_name])
        render_page(AuditLogs::Index.call(user: current_user, organization_id: params[:organization_id], filters:), ActivityBlueprint)
      end
    end
  end
end
