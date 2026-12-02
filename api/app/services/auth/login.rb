module Auth
  class Login < ApplicationService
    def initialize(params:, user_agent: nil)
      @params = attrs(params)
      @user_agent = user_agent
    end

    def call
      user = User.find_by(email: @params[:email].to_s.strip.downcase)
      raise Errors::Unauthorized.new("Invalid email or password", code: "invalid_credentials") unless user&.authenticate(@params[:password].to_s)

      { token: Tokens.issue!(user, user_agent: @user_agent), user: }
    end
  end
end
