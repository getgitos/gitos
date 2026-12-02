class SavedRepositoryBlueprint < Blueprinter::Base
  identifier :id
  fields :clone_url, :name, :provider, :full_name, :html_url, :default_branch, :created_at, :updated_at
end
