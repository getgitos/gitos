module Api
  module V1
    class RulesController < BaseController
      def index
        render_page(Rules::Index.call(user: current_user, project_id: params[:project_id]), RuleBlueprint)
      end

      def show
        render_result(Rules::Show.call(user: current_user, id: params[:id])) { |r| RuleBlueprint.render_as_hash(r) }
      end

      def create
        result = Rules::Create.call(user: current_user, project_id: params[:project_id], params: rule_params)
        render_result(result, status: :created) { |r| RuleBlueprint.render_as_hash(r) }
      end

      def update
        result = Rules::Update.call(user: current_user, id: params[:id], params: rule_params)
        render_result(result) { |r| RuleBlueprint.render_as_hash(r) }
      end

      def destroy
        render_result(Rules::Destroy.call(user: current_user, id: params[:id]), status: :no_content)
      end

      private

      def rule_params = params.permit(:name, :trigger, :column_id, :enabled)
    end
  end
end
