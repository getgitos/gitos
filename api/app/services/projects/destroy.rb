module Projects
  class Destroy < ApplicationService
    def initialize(user:, id:)
      @user = user
      @id = id
    end

    def call
      project = Access.project!(@user, @id)
      authorize!(@user, project.organization_id, "project.manage")
      transaction do
        record(action: "project.deleted", organization: project.organization_id, actor: @user, subject: project, data: { name: project.name, key: project.key })
        project.destroy!
      end
      true
    end
  end
end
