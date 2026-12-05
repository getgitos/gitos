module Projects
  class Create < ApplicationService
    FIELDS = %i[name key description color].freeze
    # Columnas iniciales en el idioma de la app que crea el proyecto (inglés por defecto).
    DEFAULT_COLUMNS = {
      "en" => [ "To do", "In progress", "In review", "Ready for main", "In main", "Deployed" ],
      "es" => [ "Por hacer", "En desarrollo", "En revisión", "Listo para main", "En main", "Desplegado" ]
    }.freeze
    GIT_STATES = %w[todo in_progress in_review ready merged deployed].freeze

    def initialize(user:, organization_id:, params:, locale: "en")
      @locale = DEFAULT_COLUMNS.key?(locale.to_s) ? locale.to_s : "en"
      @user = user
      @organization_id = organization_id
      @params = attrs(params).slice(*FIELDS)
    end

    def call
      org = Access.organization!(@user, @organization_id)
      authorize!(@user, org, "project.create")

      transaction do
        project = org.projects.create!(@params)
        DEFAULT_COLUMNS.fetch(@locale).zip(GIT_STATES).each_with_index do |(name, git_state), index|
          project.columns.create!(name:, git_state:, position: index)
        end
        record(action: "project.created", organization: org, actor: @user, subject: project, project:, data: { name: project.name, key: project.key })
        project
      end
    end
  end
end
