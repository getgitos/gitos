module Activities
  # Activity feed for a project or a card (newest first). Optional filter: action.
  class Index < ApplicationService
    def initialize(user:, project_id: nil, card_id: nil, action: nil)
      @user = user
      @project_id = project_id
      @card_id = card_id
      @action = action
    end

    def call
      scope = if @card_id
        Activity.where(card_id: Access.card!(@user, @card_id).id)
      else
        Activity.where(project_id: Access.project!(@user, @project_id).id)
      end
      scope = scope.where(action: @action) if @action.present?
      scope.includes(:actor).order(created_at: :desc, id: :desc)
    end
  end
end
