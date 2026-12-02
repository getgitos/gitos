module Organizations
  class Create < ApplicationService
    def initialize(user:, params:)
      @user = user
      @params = attrs(params)
    end

    def call
      org = transaction do
        org = Organization.create!(name: @params[:name], slug: unique_slug(@params[:slug].presence || @params[:name]))
        membership = org.memberships.create!(user: @user, role: "owner")
        record(action: "organization.created", organization: org, actor: @user, subject: org, data: { name: org.name })
        record(action: "member.added", organization: org, actor: @user, subject: membership, data: { user_id: @user.id, role: "owner" })
        org
      end
      Scope.for(@user).find(org.id)
    end

    private

    def unique_slug(source)
      base = source.to_s.parameterize.presence || "org"
      slug = base
      n = 1
      slug = "#{base}-#{n += 1}" while Organization.exists?(slug:)
      slug
    end
  end
end
