module CardLinks
  class Create < ApplicationService
    FIELDS = %i[kind provider repository ref number url state title].freeze

    def initialize(user:, card_id:, params:)
      @user = user
      @card_id = card_id
      @params = attrs(params).slice(*FIELDS)
    end

    def call
      card = Access.card!(@user, @card_id)
      authorize!(@user, card.project.organization_id, "card.update")
      identity = Identity.for(@params)
      if card.links.exists?(identity:)
        raise Errors::Validation.new("This link already exists on the card", code: "duplicate", details: { identity: [ "has already been taken" ] })
      end

      transaction do
        link = card.links.create!(@params.merge(identity:))
        record(action: "card.linked", organization: card.project.organization_id, actor: @user, subject: link, card:, data: link_data(card, link))
        link
      end
    end

    private

    def link_data(card, link) = { key: card.key, kind: link.kind, repository: link.repository, ref: link.ref, number: link.number, url: link.url }
  end
end
