# Outcome of a service call: either success with a value or failure with an Errors::Base.
class Result
  attr_reader :value, :error

  def self.success(value = nil) = new(value:)
  def self.failure(error) = new(error:)

  def initialize(value: nil, error: nil)
    @value = value
    @error = error
  end

  def success? = error.nil?
  def failure? = !success?
end
