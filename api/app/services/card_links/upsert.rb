module CardLinks
  # Creates or updates a link by identity. Returns [link, created?]. No auth (callers check).
  module Upsert
    module_function

    def call!(card, attrs)
      attrs = attrs.compact
      identity = Identity.for(attrs)
      link = card.links.find_or_initialize_by(identity:)
      created = link.new_record?
      link.assign_attributes(attrs.except(:identity))
      changed = link.changed?
      link.save!
      [ link, created, changed ]
    end
  end
end
