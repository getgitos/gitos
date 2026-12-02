module Projects
  class Update < ApplicationService
    def initialize(user:, id:, params:)
      @user = user
      @id = id
      @params = attrs(params).slice(*Create::FIELDS)
    end

    def call
      project = Access.project!(@user, @id)
      authorize!(@user, project.organization_id, "project.manage")

      transaction do
        project.update!(@params)
        if project.saved_change_to_key?
          project.cards.update_all([ "key = ? || '-' || number", project.key ])
        end
        record(action: "project.updated", organization: project.organization_id, actor: @user, subject: project, project:, data: { changes: project.saved_changes.except("updated_at") })
      end
      project
    end
  end
end
