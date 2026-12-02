class ActivityBlueprint < Blueprinter::Base
  identifier :id
  fields :action, :organization_id, :project_id, :card_id, :subject_type, :subject_id, :data, :created_at
  association :actor, blueprint: UserBlueprint
end
