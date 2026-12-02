class NotificationBlueprint < Blueprinter::Base
  identifier :id
  fields :kind, :organization_id, :card_id, :comment_id, :data, :read_at
  field(:read) { |n, _| n.read_at.present? }
  field :created_at
  association :actor, blueprint: UserBlueprint
  association :card, blueprint: CardBlueprint, view: :reference
end
