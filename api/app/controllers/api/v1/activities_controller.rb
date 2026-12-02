module Api
  module V1
    class ActivitiesController < BaseController
      def index
        result = Activities::Index.call(user: current_user, project_id: params[:project_id], card_id: params[:card_id], action: params[:action_name])
        render_page(result, ActivityBlueprint)
      end
    end
  end
end
