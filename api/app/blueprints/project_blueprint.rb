class ProjectBlueprint < Blueprinter::Base
  identifier :id
  fields :organization_id, :name, :key, :description, :color, :created_at, :updated_at

  view :detail do
    association :columns, blueprint: ColumnBlueprint
    association :repositories, blueprint: RepositoryBlueprint
  end
end
