module Api
  module V1
    class AuthController < BaseController
      skip_before_action :authenticate!, only: %i[signup login]

      rate_limit to: 10, within: 3.minutes, only: :login,
        with: -> { render_error(Errors::TooManyRequests.new("Too many login attempts, try again later")) }
      rate_limit to: 20, within: 1.hour, only: :signup,
        with: -> { render_error(Errors::TooManyRequests.new("Too many signups, try again later")) }

      def signup
        result = Auth::Signup.call(params: params.permit(:name, :email, :password), user_agent: request.user_agent)
        render_result(result, status: :created) { |v| session_json(v) }
      end

      def login
        result = Auth::Login.call(params: params.permit(:email, :password), user_agent: request.user_agent)
        render_result(result) { |v| session_json(v) }
      end

      def logout
        render_result(Auth::Logout.call(api_token: current_api_token), status: :no_content)
      end

      private

      def session_json(value) = { token: value[:token], user: UserBlueprint.render_as_hash(value[:user], view: :me) }
    end
  end
end
