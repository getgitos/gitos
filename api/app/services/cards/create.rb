module Cards
  class Create < ApplicationService
    FIELDS = %i[title description kind priority column_id position assignee_id labels estimate start_on due_on sprint_id parent_id].freeze

    def initialize(user:, project_id:, params:)
      @user = user
      @project_id = project_id
      @params = attrs(params).slice(*FIELDS)
    end

    def call
      project = Access.project!(@user, @project_id)
      authorize!(@user, project.organization_id, "card.create")
      @params[:column_id] = @params[:column_id].presence || project.columns.first&.id
      References.check!(project, @params)
      @params[:labels] = normalize_labels(@params[:labels]) if @params.key?(:labels)

      card = transaction do
        number = project.lock!.card_sequence + 1
        project.update_column(:card_sequence, number)
        position = @params[:position].presence || (Card.where(column_id: @params[:column_id]).maximum(:position).to_f + 1)
        card = project.cards.create!(@params.merge(number:, key: "#{project.key}-#{number}", position:, reporter: @user))
        record(action: "card.created", organization: project.organization_id, actor: @user, subject: card, card:, data: { key: card.key, title: card.title, column_id: card.column_id })
        Notifier.notify!(user: card.assignee, kind: "assigned", actor: @user, card:, data: { key: card.key, title: card.title }) if card.assignee
        card
      end
      card
    end

    private

    def normalize_labels(labels) = Array(labels).map { |l| l.to_s.strip }.compact_blank.uniq
  end
end
