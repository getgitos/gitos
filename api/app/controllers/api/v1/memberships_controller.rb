module Api
  module V1
    class MembershipsController < BaseController
      def index
        render_page(Memberships::Index.call(user: current_user, organization_id: params[:organization_id]), MembershipBlueprint)
      end

      def create
        result = Memberships::Create.call(user: current_user, organization_id: params[:organization_id], params: params.permit(:email, :role))
        render_result(result, status: :created) do |v|
          if v[:type] == "membership"
            { type: "membership", membership: MembershipBlueprint.render_as_hash(v[:membership]) }
          else
            { type: "invitation", invitation: InvitationBlueprint.render_as_hash(v[:invitation]) }
          end
        end
      end

      def update
        result = Memberships::Update.call(user: current_user, organization_id: params[:organization_id], id: params[:id], params: params.permit(:role))
        render_result(result) { |m| MembershipBlueprint.render_as_hash(m) }
      end

      def destroy
        result = Memberships::Destroy.call(user: current_user, organization_id: params[:organization_id], id: params[:id])
        render_result(result, status: :no_content)
      end
    end
  end
end
