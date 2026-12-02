module CardLinks
  class Update < ApplicationService
    def initialize(user:, id:, params:)
      @user = user
      @id = id
      @params = attrs(params).slice(*Create::FIELDS)
    end

    def call
      link = Access.card_child!(@user, CardLink, @id)
      card = link.card
      authorize!(@user, card.project.organization_id, "card.update")
      link.assign_attributes(@params)
      link.identity = Identity.for(link.attributes.symbolize_keys)
      transaction do
        link.save!
        if link.saved_change_to_state?
          record(action: "card.link_updated", organization: card.project.organization_id, actor: @user, subject: link, card:, data: { key: card.key, kind: link.kind, state: link.state })
        end
      end
      link
    end
  end
end
