module CardLinks
  class Destroy < ApplicationService
    def initialize(user:, id:)
      @user = user
      @id = id
    end

    def call
      link = Access.card_child!(@user, CardLink, @id)
      card = link.card
      authorize!(@user, card.project.organization_id, "card.update")
      transaction do
        link.destroy!
        record(action: "card.unlinked", organization: card.project.organization_id, actor: @user, subject: link, card:, data: { key: card.key, kind: link.kind, repository: link.repository, ref: link.ref, number: link.number })
      end
      true
    end
  end
end
