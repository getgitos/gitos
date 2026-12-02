module Api
  module V1
    class HealthController < BaseController
      skip_before_action :authenticate!

      def show
        render_result(Health::Show.call)
      end
    end
  end
end
