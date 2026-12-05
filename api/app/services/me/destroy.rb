module Me
  # Deletes the account (required by App Store 5.1.1(v)). Organizations where the
  # user is the only member are deleted with it; where they were the last owner,
  # the most senior remaining member becomes owner so the org is never orphaned.
  # Cards, comments and activity keep their content with the author set to NULL.
  class Destroy < ApplicationService
    def initialize(user:)
      @user = user
    end

    def call
      transaction do
        @user.memberships.includes(:organization).find_each do |membership|
          org = membership.organization
          others = org.memberships.where.not(user_id: @user.id)

          if others.none?
            org.destroy!
          elsif membership.role_owner? && others.where(role: "owner").none?
            successor = others.min_by { |m| [ Permissions::ROLES.index(m.role), m.created_at ] }
            successor.update!(role: "owner")
          end
        end

        @user.destroy!
      end
      true
    end
  end
end
