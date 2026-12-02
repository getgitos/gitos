module AuditLogs
  # Organization-wide activity log. Requires audit.read. Filters: action, actor_id, project_id, since, until.
  class Index < ApplicationService
    def initialize(user:, organization_id:, filters: {})
      @user = user
      @organization_id = organization_id
      @filters = attrs(filters)
    end

    def call
      org = Access.organization!(@user, @organization_id)
      authorize!(@user, org, "audit.read")
      scope = org.activities.includes(:actor)
      scope = scope.where(action: @filters[:action]) if @filters[:action].present?
      scope = scope.where(actor_id: @filters[:actor_id]) if @filters[:actor_id].present?
      scope = scope.where(project_id: @filters[:project_id]) if @filters[:project_id].present?
      scope = scope.where(created_at: Time.zone.parse(@filters[:since])..) if @filters[:since].present?
      scope = scope.where(created_at: ..Time.zone.parse(@filters[:until])) if @filters[:until].present?
      scope.order(created_at: :desc, id: :desc)
    rescue ArgumentError
      raise Errors::Validation.new("since/until must be ISO 8601 timestamps")
    end
  end
end
