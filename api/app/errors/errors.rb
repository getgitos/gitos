# Domain errors. Services raise them; ApplicationService turns them into a failed
# Result and the API renders {error: {code, message, details}} with #status.
module Errors
  class Base < StandardError
    attr_reader :code, :details

    def initialize(message = nil, code: nil, details: nil)
      super(message || default_message)
      @code = code || default_code
      @details = details || {}
    end

    def status = :internal_server_error
    def default_code = "error"
    def default_message = "Something went wrong"
  end

  class BadRequest < Base
    def status = :bad_request
    def default_code = "bad_request"
    def default_message = "Bad request"
  end

  class Unauthorized < Base
    def status = :unauthorized
    def default_code = "unauthorized"
    def default_message = "Authentication required"
  end

  class Forbidden < Base
    def status = :forbidden
    def default_code = "forbidden"
    def default_message = "You do not have permission to do this"
  end

  class NotFound < Base
    def status = :not_found
    def default_code = "not_found"
    def default_message = "Not found"
  end

  class TooManyRequests < Base
    def status = :too_many_requests
    def default_code = "rate_limited"
    def default_message = "Too many requests, try again later"
  end

  class Unavailable < Base
    def status = :service_unavailable
    def default_code = "unavailable"
    def default_message = "Not available"
  end

  class Validation < Base
    def status = :unprocessable_content
    def default_code = "validation_failed"
    def default_message = "Validation failed"

    def self.from_record(record)
      new(record.errors.full_messages.to_sentence, details: record.errors.to_hash)
    end
  end
end
