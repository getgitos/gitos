module Cards
  class Update < ApplicationService
    FIELDS = (Create::FIELDS - %i[position]).freeze
    TRACKED = %w[title kind priority assignee_id labels estimate start_on due_on sprint_id parent_id description].freeze

    def initialize(user:, id:, params:)
      @user = user
      @id = id
      @params = attrs(params).slice(*FIELDS)
    end

    def call
      card = Access.card!(@user, @id)
      project = card.project
      authorize!(@user, project.organization_id, "card.update")
      column_change = @params.delete(:column_id)
      References.check!(project, @params, card:)
      @params[:labels] = Array(@params[:labels]).map { |l| l.to_s.strip }.compact_blank.uniq if @params.key?(:labels)

      transaction do
        card.update!(@params)
        changes = card.saved_changes.slice(*TRACKED)
        if changes.any?
          data = changes.transform_values { |(from, to)| { from:, to: } }
          data["description"] = { changed: true } if data.key?("description")
          record(action: "card.updated", organization: project.organization_id, actor: @user, subject: card, card:, data: { key: card.key, changes: data })
        end
        if changes.key?("assignee_id") && card.assignee
          record(action: "card.assigned", organization: project.organization_id, actor: @user, subject: card, card:, data: { key: card.key, assignee_id: card.assignee_id })
          Notifier.notify!(user: card.assignee, kind: "assigned", actor: @user, card:, data: { key: card.key, title: card.title })
        end
        Move.new(user: @user, id: card.id, column_id: column_change).move!(card) if column_change.present? && column_change.to_i != card.column_id
      end
      card.reload
    end
  end
end
