module Auth
  class Logout < ApplicationService
    def initialize(api_token:)
      @api_token = api_token
    end

    def call
      @api_token.destroy!
      true
    end
  end
end
