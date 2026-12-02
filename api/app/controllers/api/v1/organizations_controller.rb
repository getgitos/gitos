module Api
  module V1
    class OrganizationsController < BaseController
      def index
        render_page(Organizations::Index.call(user: current_user), OrganizationBlueprint)
      end

      def show
        render_result(Organizations::Show.call(user: current_user, id: params[:id])) { |o| OrganizationBlueprint.render_as_hash(o) }
      end

      def create
        result = Organizations::Create.call(user: current_user, params: org_params)
        render_result(result, status: :created) { |o| OrganizationBlueprint.render_as_hash(o) }
      end

      def update
        result = Organizations::Update.call(user: current_user, id: params[:id], params: org_params)
        render_result(result) { |o| OrganizationBlueprint.render_as_hash(o) }
      end

      def destroy
        render_result(Organizations::Destroy.call(user: current_user, id: params[:id]), status: :no_content)
      end

      def permissions
        render_result(Organizations::Permissions.call(user: current_user, id: params[:id]))
      end

      private

      def org_params = params.permit(:name, :slug)
    end
  end
end
