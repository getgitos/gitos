module Api
  module V1
    # Repos del usuario sincronizados entre sus dispositivos (solo URL y metadatos).
    class SavedRepositoriesController < BaseController
      def index
        render_page(SavedRepositories::Index.call(user: current_user), SavedRepositoryBlueprint)
      end

      def create
        result = SavedRepositories::Upsert.call(user: current_user, params: params.permit(:clone_url, :name, :provider, :full_name, :html_url, :default_branch))
        render_result(result) { |r| SavedRepositoryBlueprint.render_as_hash(r) }
      end

      def destroy
        render_result(SavedRepositories::Destroy.call(user: current_user, id: params[:id]), status: :no_content)
      end
    end
  end
end
