module Api
  module V1
    class CommentsController < BaseController
      def index
        render_page(Comments::Index.call(user: current_user, card_id: params[:card_id]), CommentBlueprint)
      end

      def create
        result = Comments::Create.call(user: current_user, card_id: params[:card_id], params: params.permit(:body))
        render_result(result, status: :created) { |c| CommentBlueprint.render_as_hash(c) }
      end

      def update
        result = Comments::Update.call(user: current_user, id: params[:id], params: params.permit(:body))
        render_result(result) { |c| CommentBlueprint.render_as_hash(c) }
      end

      def destroy
        render_result(Comments::Destroy.call(user: current_user, id: params[:id]), status: :no_content)
      end
    end
  end
end
