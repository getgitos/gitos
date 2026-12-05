module Api
  module V1
    class MeController < BaseController
      def show
        render_result(Me::Show.call(user: current_user)) { |u| UserBlueprint.render_as_hash(u, view: :me) }
      end

      def update
        result = Me::Update.call(user: current_user, params: params.permit(:name, :avatar_url, :github_login, :bitbucket_login))
        render_result(result) { |u| UserBlueprint.render_as_hash(u, view: :me) }
      end

      def destroy
        render_result(Me::Destroy.call(user: current_user), status: :no_content)
      end
    end
  end
end
