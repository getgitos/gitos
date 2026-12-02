module Api
  module V1
    class RepositoriesController < BaseController
      def index
        render_page(Repositories::Index.call(user: current_user, project_id: params[:project_id]), RepositoryBlueprint)
      end

      def show
        render_result(Repositories::Show.call(user: current_user, id: params[:id])) { |r| RepositoryBlueprint.render_as_hash(r) }
      end

      def create
        result = Repositories::Create.call(user: current_user, project_id: params[:project_id], params: repository_params)
        render_result(result, status: :created) { |r| RepositoryBlueprint.render_as_hash(r) }
      end

      def update
        result = Repositories::Update.call(user: current_user, id: params[:id], params: repository_params)
        render_result(result) { |r| RepositoryBlueprint.render_as_hash(r) }
      end

      def destroy
        render_result(Repositories::Destroy.call(user: current_user, id: params[:id]), status: :no_content)
      end

      private

      def repository_params = params.permit(:provider, :full_name, :clone_url, :default_branch, :html_url)
    end
  end
end
