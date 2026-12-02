module Comments
  class Index < ApplicationService
    def initialize(user:, card_id:)
      @user = user
      @card_id = card_id
    end

    def call = Access.card!(@user, @card_id).comments.includes(:author)
  end
end
