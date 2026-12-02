module Cards
  # Moves a card to a column and position. Without position the card goes to the end.
  class Move < ApplicationService
    def initialize(user:, id:, column_id:, position: nil, via: nil)
      @user = user
      @id = id
      @column_id = column_id
      @position = position
      @via = via
    end

    def call
      card = Access.card!(@user, @id)
      authorize!(@user, card.project.organization_id, "card.move")
      transaction { move!(card) }
      card.reload
    end

    # Performs the move without lookups/authorization (used by Update and Events).
    def move!(card)
      column = card.project.columns.find_by(id: @column_id.presence || card.column_id)
      raise Errors::Validation.new("Column must be a column of this project", details: { column_id: [ "must be a column of this project" ] }) unless column

      from = card.column_id
      position = @position.presence&.to_f || (column.cards.where.not(id: card.id).maximum(:position).to_f + 1)
      card.update!(column_id: column.id, position:)
      if from != column.id
        data = { key: card.key, from_column_id: from, to_column_id: column.id, to_column: column.name, git_state: column.git_state }
        data.merge!(@via) if @via
        record(action: "card.moved", organization: card.project.organization_id, actor: @user, subject: card, card:, data:)
      end
      card
    end
  end
end
