class CardLinkBlueprint < Blueprinter::Base
  identifier :id
  fields :card_id, :kind, :provider, :repository, :ref, :number, :url, :state, :title, :created_at, :updated_at
end
