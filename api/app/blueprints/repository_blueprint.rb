class RepositoryBlueprint < Blueprinter::Base
  identifier :id
  fields :project_id, :provider, :full_name, :clone_url, :default_branch, :html_url, :created_at, :updated_at
end
