class CommentBlueprint < Blueprinter::Base
  identifier :id
  fields :card_id, :body, :edited_at, :created_at, :updated_at
  association :author, blueprint: UserBlueprint
end
