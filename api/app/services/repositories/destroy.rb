module Repositories
  class Destroy < ApplicationService
    def initialize(user:, id:)
      @user = user
      @id = id
    end

    def call
      repository = Access.project_child!(@user, Repository, @id)
      project = repository.project
      authorize!(@user, project.organization_id, "project.manage")
      transaction do
        repository.destroy!
        record(action: "repository.removed", organization: project.organization_id, actor: @user, subject: repository, project:, data: { full_name: repository.full_name })
      end
      true
    end
  end
end
