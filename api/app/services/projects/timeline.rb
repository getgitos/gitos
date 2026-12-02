module Projects
  # Cards that have dates overlapping [from, to] (with links) plus overlapping sprints, for a Gantt view.
  class Timeline < ApplicationService
    def initialize(user:, id:, from: nil, to: nil)
      @user = user
      @id = id
      @from = parse_date(from, :from) || Date.current - 30
      @to = parse_date(to, :to) || Date.current + 90
    end

    def call
      project = Access.project!(@user, @id)
      cards = project.cards.includes(:assignee, :links)
        .where("start_on IS NOT NULL OR due_on IS NOT NULL")
        .where("COALESCE(start_on, due_on) <= ? AND COALESCE(due_on, start_on) >= ?", @to, @from)
        .order(Arel.sql("COALESCE(start_on, due_on)"), :id)
      sprints = project.sprints
        .where("starts_on IS NULL OR starts_on <= ?", @to)
        .where("ends_on IS NULL OR ends_on >= ?", @from)
        .order(:starts_on, :id)
      { project:, from: @from, to: @to, cards:, sprints: }
    end

    private

    def parse_date(value, field)
      return if value.blank?

      Date.iso8601(value.to_s)
    rescue Date::Error
      raise Errors::Validation.new("#{field} must be an ISO date (YYYY-MM-DD)", details: { field => [ "is not a valid date" ] })
    end
  end
end
