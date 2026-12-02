# Appends to the activity/audit log. Called from services inside their transaction.
module ActivityLog
  module_function

  def record!(action:, organization:, actor: nil, subject: nil, project: nil, card: nil, data: {})
    Activity.create!(
      action:,
      organization_id: organization.is_a?(Organization) ? organization.id : organization,
      actor:,
      project_id: project&.id || card&.project_id,
      card_id: card&.id,
      subject_type: subject&.class&.name,
      subject_id: subject&.id,
      data: data.as_json
    )
  end
end
