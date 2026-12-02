module Auth
  class Authenticate < ApplicationService
    def initialize(raw_token:)
      @raw_token = raw_token
    end

    def call
      raise Errors::Unauthorized.new("Missing bearer token") if @raw_token.blank?

      Tokens.find(@raw_token) || raise(Errors::Unauthorized.new("Invalid or expired token"))
    end
  end
end
