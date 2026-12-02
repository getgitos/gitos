class OrganizationBlueprint < Blueprinter::Base
  identifier :id
  fields :name, :slug
  field(:role) { |org, _| org.has_attribute?(:current_role) ? org[:current_role] : nil }
  fields :created_at, :updated_at
end
