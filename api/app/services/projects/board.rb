module Projects
  # Columns (ordered) with their ordered cards in one payload.
  # Optional filters: sprint_id, assignee_id, label.
  class Board < ApplicationService
    def initialize(user:, id:, filters: {})
      @user = user
      @id = id
      @filters = attrs(filters)
    end

    def call
      project = Access.project!(@user, @id)
      columns = project.columns.to_a
      cards = project.cards.includes(:assignee, :links).order(:position, :id)
      cards = cards.where(sprint_id: @filters[:sprint_id] == "none" ? nil : @filters[:sprint_id]) if @filters[:sprint_id].present?
      cards = cards.where(assignee_id: @filters[:assignee_id]) if @filters[:assignee_id].present?
      cards = cards.where("? = ANY(labels)", @filters[:label]) if @filters[:label].present?
      by_column = cards.group_by(&:column_id)
      { project:, columns: columns.map { |column| { column:, cards: by_column.fetch(column.id, []) } } }
    end
  end
end
