module Api
  module V1
    class InvitationsController < BaseController
      def index
        render_page(Invitations::Index.call(user: current_user, organization_id: params[:organization_id]), InvitationBlueprint)
      end

      def destroy
        render_result(Invitations::Destroy.call(user: current_user, id: params[:id]), status: :no_content)
      end

      def accept
        result = Invitations::Accept.call(user: current_user, token: params[:token])
        render_result(result) { |m| MembershipBlueprint.render_as_hash(m) }
      end
    end
  end
end
