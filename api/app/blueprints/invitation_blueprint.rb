class InvitationBlueprint < Blueprinter::Base
  identifier :id
  fields :organization_id, :email, :role, :token, :expires_at, :accepted_at, :created_at
  association :invited_by, blueprint: UserBlueprint
end
