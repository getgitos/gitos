module Comments
  class Create < ApplicationService
    def initialize(user:, card_id:, params:)
      @user = user
      @card_id = card_id
      @params = attrs(params)
    end

    def call
      card = Access.card!(@user, @card_id)
      authorize!(@user, card.project.organization_id, "comment.create")
      transaction do
        comment = card.comments.create!(body: @params[:body], author: @user)
        record(action: "comment.created", organization: card.project.organization_id, actor: @user, subject: comment, card:, data: { key: card.key, excerpt: comment.body.truncate(140) })
        NotifyMentions.call!(comment, actor: @user)
        comment
      end
    end
  end
end
