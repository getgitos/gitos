module Auth
  class Signup < ApplicationService
    def initialize(params:, user_agent: nil)
      @params = attrs(params)
      @user_agent = user_agent
    end

    def call
      transaction do
        raise Errors::Validation.new("Password can't be blank", details: { password: [ "can't be blank" ] }) if @params[:password].blank?

        user = User.create!(name: @params[:name], email: @params[:email], password: @params[:password])
        { token: Tokens.issue!(user, user_agent: @user_agent), user: }
      end
    end
  end
end
