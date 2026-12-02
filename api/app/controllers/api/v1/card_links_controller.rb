module Api
  module V1
    class CardLinksController < BaseController
      def index
        render_page(CardLinks::Index.call(user: current_user, card_id: params[:card_id]), CardLinkBlueprint)
      end

      def create
        result = CardLinks::Create.call(user: current_user, card_id: params[:card_id], params: link_params)
        render_result(result, status: :created) { |l| CardLinkBlueprint.render_as_hash(l) }
      end

      def update
        result = CardLinks::Update.call(user: current_user, id: params[:id], params: link_params)
        render_result(result) { |l| CardLinkBlueprint.render_as_hash(l) }
      end

      def destroy
        render_result(CardLinks::Destroy.call(user: current_user, id: params[:id]), status: :no_content)
      end

      private

      def link_params = params.permit(:kind, :provider, :repository, :ref, :number, :url, :state, :title)
    end
  end
end
