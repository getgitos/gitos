module Api
  module V1
    class SprintsController < BaseController
      def index
        render_page(Sprints::Index.call(user: current_user, project_id: params[:project_id], state: params[:state]), SprintBlueprint)
      end

      def show
        render_result(Sprints::Show.call(user: current_user, id: params[:id])) { |s| SprintBlueprint.render_as_hash(s) }
      end

      def create
        result = Sprints::Create.call(user: current_user, project_id: params[:project_id], params: sprint_params)
        render_result(result, status: :created) { |s| SprintBlueprint.render_as_hash(s) }
      end

      def update
        result = Sprints::Update.call(user: current_user, id: params[:id], params: sprint_params)
        render_result(result) { |s| SprintBlueprint.render_as_hash(s) }
      end

      def destroy
        render_result(Sprints::Destroy.call(user: current_user, id: params[:id]), status: :no_content)
      end

      private

      def sprint_params = params.permit(:name, :goal, :starts_on, :ends_on, :state)
    end
  end
end
