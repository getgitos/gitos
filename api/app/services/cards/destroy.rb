module Cards
  class Destroy < ApplicationService
    def initialize(user:, id:)
      @user = user
      @id = id
    end

    def call
      card = Access.card!(@user, @id)
      project = card.project
      authorize!(@user, project.organization_id, "card.delete")
      transaction do
        record(action: "card.deleted", organization: project.organization_id, actor: @user, subject: card, project:, data: { key: card.key, title: card.title })
        card.destroy!
      end
      true
    end
  end
end
