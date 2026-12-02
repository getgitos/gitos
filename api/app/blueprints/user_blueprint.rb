class UserBlueprint < Blueprinter::Base
  identifier :id
  fields :name, :email, :avatar_url, :github_login, :bitbucket_login

  view :me do
    fields :created_at, :updated_at
  end
end
