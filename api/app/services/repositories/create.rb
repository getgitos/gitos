module Repositories
  class Create < ApplicationService
    FIELDS = %i[provider full_name clone_url default_branch html_url].freeze

    def initialize(user:, project_id:, params:)
      @user = user
      @project_id = project_id
      @params = attrs(params).slice(*FIELDS).compact_blank
    end

    def call
      project = Access.project!(@user, @project_id)
      authorize!(@user, project.organization_id, "project.manage")
      transaction do
        repository = project.repositories.create!(@params)
        record(action: "repository.added", organization: project.organization_id, actor: @user, subject: repository, project:, data: { provider: repository.provider, full_name: repository.full_name })
        repository
      end
    end
  end
end
