module Organizations
  class Update < ApplicationService
    def initialize(user:, id:, params:)
      @user = user
      @id = id
      @params = attrs(params).slice(:name, :slug)
    end

    def call
      org = Access.organization!(@user, @id)
      authorize!(@user, org, "org.manage")
      @params[:slug] = @params[:slug].to_s.parameterize if @params.key?(:slug)
      transaction do
        org.update!(@params)
        record(action: "organization.updated", organization: org, actor: @user, subject: org, data: { changes: org.saved_changes.except("updated_at") })
      end
      Scope.for(@user).find(org.id)
    end
  end
end
