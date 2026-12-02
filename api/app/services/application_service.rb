# Base class for every service. Subclasses implement #call and may raise Errors::*;
# `.call` always returns a Result.
class ApplicationService
  def self.call(...)
    new(...).run
  end

  def run
    Result.success(call)
  rescue Errors::Base => e
    Result.failure(e)
  rescue ActiveRecord::RecordInvalid => e
    Result.failure(Errors::Validation.from_record(e.record))
  rescue ActiveRecord::RecordNotFound => e
    Result.failure(Errors::NotFound.new("#{e.model || 'Record'} not found"))
  rescue ActiveRecord::RecordNotUnique => e
    Result.failure(Errors::Validation.new("Already exists", code: "duplicate", details: { base: [ e.message.lines.first.to_s.strip ] }))
  end

  private

  def transaction(&) = ActiveRecord::Base.transaction(&)

  def authorize!(user, organization, permission) = Access.authorize!(user, organization, permission)

  def record(...) = ActivityLog.record!(...)

  def invalid!(field, message)
    raise Errors::Validation.new("#{field.to_s.humanize} #{message}", details: { field.to_sym => [ message ] })
  end

  # Strong params come in as ActionController::Parameters; normalize to a plain hash.
  def attrs(params) = params.respond_to?(:to_h) ? params.to_h.with_indifferent_access : {}.with_indifferent_access
end
