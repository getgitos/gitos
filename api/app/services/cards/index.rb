module Cards
  # Filters: q, column_id, assignee_id, sprint_id ("none" = backlog), kind, priority,
  # label, parent_id ("none" = top-level only), mine=true.
  class Index < ApplicationService
    def initialize(user:, project_id:, filters: {})
      @user = user
      @project_id = project_id
      @filters = attrs(filters)
    end

    def call
      project = Access.project!(@user, @project_id)
      scope = project.cards.includes(:assignee, :links)
      f = @filters
      scope = scope.where(column_id: f[:column_id]) if f[:column_id].present?
      scope = scope.where(assignee_id: f[:assignee_id] == "none" ? nil : f[:assignee_id]) if f[:assignee_id].present?
      scope = scope.where(sprint_id: f[:sprint_id] == "none" ? nil : f[:sprint_id]) if f[:sprint_id].present?
      scope = scope.where(parent_id: f[:parent_id] == "none" ? nil : f[:parent_id]) if f[:parent_id].present?
      scope = scope.where(kind: f[:kind]) if f[:kind].present?
      scope = scope.where(priority: f[:priority]) if f[:priority].present?
      scope = scope.where("? = ANY(cards.labels)", f[:label]) if f[:label].present?
      scope = scope.where(assignee_id: @user.id) if ActiveModel::Type::Boolean.new.cast(f[:mine])
      if f[:q].present?
        q = "%#{ActiveRecord::Base.sanitize_sql_like(f[:q].to_s.strip)}%"
        scope = scope.where("cards.title ILIKE :q OR cards.description ILIKE :q OR cards.key ILIKE :q", q:)
      end
      scope.order(number: :desc)
    end
  end
end
