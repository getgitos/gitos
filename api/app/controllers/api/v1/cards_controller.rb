module Api
  module V1
    class CardsController < BaseController
      CARD_FIELDS = [ :title, :description, :kind, :priority, :column_id, :position, :assignee_id, :estimate,
                     :start_on, :due_on, :sprint_id, :parent_id, { labels: [] } ].freeze

      def index
        filters = params.permit(:q, :column_id, :assignee_id, :sprint_id, :kind, :priority, :label, :parent_id, :mine)
        render_page(Cards::Index.call(user: current_user, project_id: params[:project_id], filters:), CardBlueprint)
      end

      def show
        render_result(Cards::Show.call(user: current_user, id: params[:id])) { |c| detail(c) }
      end

      def by_key
        render_result(Cards::ByKey.call(user: current_user, key: params[:key])) { |c| detail(c) }
      end

      def create
        result = Cards::Create.call(user: current_user, project_id: params[:project_id], params: params.permit(*CARD_FIELDS))
        render_result(result, status: :created) { |c| detail(c) }
      end

      def update
        result = Cards::Update.call(user: current_user, id: params[:id], params: params.permit(*CARD_FIELDS))
        render_result(result) { |c| detail(c) }
      end

      def move
        result = Cards::Move.call(user: current_user, id: params[:id], column_id: params.require(:column_id), position: params[:position])
        render_result(result) { |c| detail(c) }
      end

      def destroy
        render_result(Cards::Destroy.call(user: current_user, id: params[:id]), status: :no_content)
      end

      private

      def detail(card) = CardBlueprint.render_as_hash(card, view: :detail)
    end
  end
end
