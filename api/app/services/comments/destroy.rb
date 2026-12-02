module Comments
  # The author can delete their comment; roles with card.delete can delete any comment.
  class Destroy < ApplicationService
    def initialize(user:, id:)
      @user = user
      @id = id
    end

    def call
      comment = Access.card_child!(@user, Comment, @id)
      card = comment.card
      authorize!(@user, card.project.organization_id, "card.delete") unless comment.author_id == @user.id
      transaction do
        comment.destroy!
        record(action: "comment.deleted", organization: card.project.organization_id, actor: @user, subject: comment, card:, data: { key: card.key })
      end
      true
    end
  end
end
