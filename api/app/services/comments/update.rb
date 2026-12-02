module Comments
  # Only the author can edit a comment.
  class Update < ApplicationService
    def initialize(user:, id:, params:)
      @user = user
      @id = id
      @params = attrs(params)
    end

    def call
      comment = Access.card_child!(@user, Comment, @id)
      raise Errors::Forbidden.new("Only the author can edit a comment") unless comment.author_id == @user.id

      transaction do
        comment.update!(body: @params[:body], edited_at: Time.current)
        record(action: "comment.updated", organization: comment.card.project.organization_id, actor: @user, subject: comment, card: comment.card, data: { key: comment.card.key })
        NotifyMentions.call!(comment, actor: @user)
      end
      comment
    end
  end
end
