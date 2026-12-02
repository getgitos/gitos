module Projects
  class Create < ApplicationService
    FIELDS = %i[name key description color].freeze
    DEFAULT_COLUMNS = [
      [ "Por hacer", "todo" ],
      [ "En desarrollo", "in_progress" ],
      [ "En revisión", "in_review" ],
      [ "Listo para main", "ready" ],
      [ "En main", "merged" ],
      [ "Desplegado", "deployed" ]
    ].freeze

    def initialize(user:, organization_id:, params:)
      @user = user
      @organization_id = organization_id
      @params = attrs(params).slice(*FIELDS)
    end

    def call
      org = Access.organization!(@user, @organization_id)
      authorize!(@user, org, "project.create")

      transaction do
        project = org.projects.create!(@params)
        DEFAULT_COLUMNS.each_with_index do |(name, git_state), index|
          project.columns.create!(name:, git_state:, position: index)
        end
        record(action: "project.created", organization: org, actor: @user, subject: project, project:, data: { name: project.name, key: project.key })
        project
      end
    end
  end
end
