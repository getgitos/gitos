class MembershipBlueprint < Blueprinter::Base
  identifier :id
  fields :organization_id, :user_id, :role, :created_at, :updated_at
  association :user, blueprint: UserBlueprint
end
