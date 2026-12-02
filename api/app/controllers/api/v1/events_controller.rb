module Api
  module V1
    class EventsController < BaseController
      def create
        result = Events::Create.call(user: current_user, project_id: params[:project_id], params: params.permit(*Events::Create::FIELDS))
        render_result(result) do |v|
          {
            type: v[:type],
            matched_keys: v[:matched_keys],
            rule_id: v[:rule_id],
            results: v[:results],
            cards: CardBlueprint.render_as_hash(v[:cards], view: :with_links)
          }
        end
      end
    end
  end
end
