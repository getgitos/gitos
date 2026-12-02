# Membership-scoped lookups. Non-members get NotFound (404); members lacking a
# permission get Forbidden (403).
module Access
  module_function

  def membership(user, organization)
    Membership.find_by(user_id: user.id, organization_id: organization_id_of(organization))
  end

  def membership!(user, organization)
    membership(user, organization) || raise(Errors::NotFound.new("Organization not found"))
  end

  def authorize!(user, organization, permission)
    m = membership!(user, organization)
    return m if Permissions.allowed?(m.role, permission)

    raise Errors::Forbidden.new("Your role (#{m.role}) lacks the '#{permission}' permission", details: { permission:, role: m.role })
  end

  def organization_ids(user) = Membership.where(user_id: user.id).select(:organization_id)

  def organization!(user, id)
    Organization.where(id: organization_ids(user)).find_by(id:) || raise(Errors::NotFound.new("Organization not found"))
  end

  def project!(user, id)
    Project.where(organization_id: organization_ids(user)).find_by(id:) || raise(Errors::NotFound.new("Project not found"))
  end

  def card!(user, id)
    Card.joins(:project).where(projects: { organization_id: organization_ids(user) }).find_by(id:) ||
      raise(Errors::NotFound.new("Card not found"))
  end

  # Child records of a project (columns, sprints, rules, repositories).
  def project_child!(user, model, id)
    model.joins(:project).where(projects: { organization_id: organization_ids(user) }).find_by(id:) ||
      raise(Errors::NotFound.new("#{model.model_name.human} not found"))
  end

  # Child records of a card (links, comments).
  def card_child!(user, model, id)
    model.joins(card: :project).where(projects: { organization_id: organization_ids(user) }).find_by(id:) ||
      raise(Errors::NotFound.new("#{model.model_name.human} not found"))
  end

  def organization_id_of(organization)
    organization.is_a?(Organization) ? organization.id : organization
  end
end
