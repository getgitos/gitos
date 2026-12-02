module Api
  module V1
    class ColumnsController < BaseController
      def index
        render_page(Columns::Index.call(user: current_user, project_id: params[:project_id]), ColumnBlueprint)
      end

      def show
        render_result(Columns::Show.call(user: current_user, id: params[:id])) { |c| ColumnBlueprint.render_as_hash(c) }
      end

      def create
        result = Columns::Create.call(user: current_user, project_id: params[:project_id], params: params.permit(:name, :position, :git_state, :wip_limit))
        render_result(result, status: :created) { |c| ColumnBlueprint.render_as_hash(c) }
      end

      def update
        result = Columns::Update.call(user: current_user, id: params[:id], params: params.permit(:name, :git_state, :wip_limit))
        render_result(result) { |c| ColumnBlueprint.render_as_hash(c) }
      end

      def reorder
        result = Columns::Reorder.call(user: current_user, project_id: params[:project_id], column_ids: params.require(:column_ids))
        render_result(result) { |cols| ColumnBlueprint.render_as_hash(cols) }
      end

      def destroy
        result = Columns::Destroy.call(user: current_user, id: params[:id], move_to_column_id: params[:move_to_column_id])
        render_result(result, status: :no_content)
      end
    end
  end
end
