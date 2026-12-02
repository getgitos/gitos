# Creates in-app notifications. Never notifies the actor about their own action.
module Notifier
  module_function

  def notify!(user:, kind:, actor:, card: nil, comment: nil, data: {})
    return if user.nil? || user.id == actor&.id

    Notification.create!(
      user:, kind:, actor:, card:, comment:,
      organization_id: card&.project&.organization_id,
      data: data.as_json
    )
  end
end
