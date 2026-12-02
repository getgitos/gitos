class SprintBlueprint < Blueprinter::Base
  identifier :id
  fields :project_id, :name, :goal, :starts_on, :ends_on, :state, :created_at, :updated_at
end
