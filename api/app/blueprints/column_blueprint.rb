class ColumnBlueprint < Blueprinter::Base
  identifier :id
  fields :project_id, :name, :position, :git_state, :wip_limit, :created_at, :updated_at
end
