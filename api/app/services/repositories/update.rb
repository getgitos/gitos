module Repositories
  class Update < ApplicationService
    def initialize(user:, id:, params:)
      @user = user
      @id = id
      @params = attrs(params).slice(*Create::FIELDS)
    end

    def call
      repository = Access.project_child!(@user, Repository, @id)
      authorize!(@user, repository.project.organization_id, "project.manage")
      repository.update!(@params)
      repository
    end
  end
end
