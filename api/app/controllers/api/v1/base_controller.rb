module Api
  module V1
    # Bearer auth, error rendering and response helpers. No business logic here:
    # every action delegates to a service and renders its Result.
    class BaseController < ApplicationController
      include ActionController::HttpAuthentication::Token::ControllerMethods

      wrap_parameters false
      before_action :authenticate!

      rescue_from ActionController::ParameterMissing do |e|
        render_error(Errors::Validation.new(e.message, code: "parameter_missing", details: { e.param => [ "is required" ] }))
      end
      rescue_from ActionDispatch::Http::Parameters::ParseError do
        render_error(Errors::BadRequest.new("Malformed JSON body"))
      end

      private

      attr_reader :current_user, :current_api_token

      def authenticate!
        raw = authenticate_with_http_token { |token, _| token }
        result = Auth::Authenticate.call(raw_token: raw)
        return render_error(result.error) if result.failure?

        @current_api_token = result.value
        @current_user = result.value.user
      end

      # Renders a service Result. The block turns the value into a JSON-ready hash.
      def render_result(result, status: :ok)
        return render_error(result.error) if result.failure?
        return head(:no_content) if status == :no_content

        render json: (block_given? ? yield(result.value) : result.value), status:
      end

      # Paginates a relation returned by a service and renders it with a blueprint.
      def render_page(result, blueprint, view: :default, scope: nil)
        return render_error(result.error) if result.failure?

        page = Paginate.call(scope || result.value, page: params[:page], per_page: params[:per_page])
        response.headers["X-Total-Count"] = page.total.to_s
        response.headers["X-Page"] = page.page.to_s
        response.headers["X-Per-Page"] = page.per_page.to_s
        render json: blueprint.render_as_hash(page.records, view:)
      end

      def render_error(error)
        render json: { error: { code: error.code, message: error.message, details: error.details } }, status: error.status
      end
    end
  end
end
