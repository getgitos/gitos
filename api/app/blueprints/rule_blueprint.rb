class RuleBlueprint < Blueprinter::Base
  identifier :id
  fields :project_id, :name, :trigger, :column_id, :enabled, :created_at, :updated_at
end
