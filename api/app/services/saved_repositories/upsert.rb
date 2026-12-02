module SavedRepositories
  # Guarda (o actualiza) un repo en la lista del usuario, identificado por su clone_url.
  class Upsert < ApplicationService
    FIELDS = %i[clone_url name provider full_name html_url default_branch].freeze

    def initialize(user:, params:)
      @user = user
      @params = attrs(params).slice(*FIELDS).compact_blank
    end

    def call
      url = @params[:clone_url].to_s.strip.delete_suffix("/")
      invalid!(:clone_url, "is required") if url.empty?
      repo = @user.saved_repositories.find_or_initialize_by(clone_url: url)
      repo.assign_attributes(@params.except(:clone_url))
      repo.name ||= url.split(%r{[/:]}).last.to_s.delete_suffix(".git")
      repo.save!
      repo.touch unless repo.previously_new_record? || repo.saved_changes?
      repo
    end
  end
end
