module Api
  module V1
    class ProjectsController < BaseController
      def index
        render_page(Projects::Index.call(user: current_user, organization_id: params[:organization_id]), ProjectBlueprint)
      end

      def show
        render_result(Projects::Show.call(user: current_user, id: params[:id])) { |p| ProjectBlueprint.render_as_hash(p, view: :detail) }
      end

      def create
        result = Projects::Create.call(user: current_user, organization_id: params[:organization_id], params: project_params, locale: params[:locale])
        render_result(result, status: :created) { |p| ProjectBlueprint.render_as_hash(p, view: :detail) }
      end

      def update
        result = Projects::Update.call(user: current_user, id: params[:id], params: project_params)
        render_result(result) { |p| ProjectBlueprint.render_as_hash(p, view: :detail) }
      end

      def destroy
        render_result(Projects::Destroy.call(user: current_user, id: params[:id]), status: :no_content)
      end

      def board
        result = Projects::Board.call(user: current_user, id: params[:id], filters: params.permit(:sprint_id, :assignee_id, :label))
        render_result(result) do |v|
          {
            project: ProjectBlueprint.render_as_hash(v[:project]),
            columns: v[:columns].map do |entry|
              ColumnBlueprint.render_as_hash(entry[:column]).merge(
                cards_count: entry[:cards].size,
                cards: CardBlueprint.render_as_hash(entry[:cards])
              )
            end
          }
        end
      end

      def timeline
        result = Projects::Timeline.call(user: current_user, id: params[:id], from: params[:from], to: params[:to])
        render_result(result) do |v|
          {
            project: ProjectBlueprint.render_as_hash(v[:project]),
            from: v[:from],
            to: v[:to],
            cards: CardBlueprint.render_as_hash(v[:cards], view: :with_links),
            sprints: SprintBlueprint.render_as_hash(v[:sprints])
          }
        end
      end

      private

      def project_params = params.permit(:name, :key, :description, :color)
    end
  end
end
