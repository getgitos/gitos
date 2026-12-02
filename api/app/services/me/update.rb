module Me
  class Update < ApplicationService
    FIELDS = %i[name avatar_url github_login bitbucket_login].freeze

    def initialize(user:, params:)
      @user = user
      @params = attrs(params).slice(*FIELDS)
    end

    def call
      @user.update!(@params)
      @user
    end
  end
end
