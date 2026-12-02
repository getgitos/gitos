module Cards
  # Resolves a key like "RKM-12" across all the user's organizations.
  class ByKey < ApplicationService
    def initialize(user:, key:)
      @user = user
      @key = key.to_s.strip.upcase
    end

    def call
      match = @key.match(/\A([A-Z][A-Z0-9]*)-(\d+)\z/)
      raise Errors::NotFound.new("Card not found") unless match

      Card.joins(:project)
        .where(projects: { organization_id: Access.organization_ids(@user), key: match[1] })
        .order(:id).find_by(number: match[2].to_i) || raise(Errors::NotFound.new("Card #{@key} not found"))
    end
  end
end
