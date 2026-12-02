module Cards
  # Validates that ids referenced by a card belong to the same project/organization.
  module References
    module_function

    def check!(project, attrs, card: nil)
      if attrs.key?(:column_id) && !project.columns.exists?(id: attrs[:column_id])
        fail!(:column_id, "must be a column of this project")
      end
      if attrs[:sprint_id].present? && !project.sprints.exists?(id: attrs[:sprint_id])
        fail!(:sprint_id, "must be a sprint of this project")
      end
      if attrs[:assignee_id].present? && !Membership.exists?(organization_id: project.organization_id, user_id: attrs[:assignee_id])
        fail!(:assignee_id, "must be a member of the organization")
      end
      if attrs[:parent_id].present?
        parent = project.cards.find_by(id: attrs[:parent_id])
        fail!(:parent_id, "must be a card of this project") unless parent
        fail!(:parent_id, "cannot be the card itself or one of its subtasks") if card && descendant_or_self?(card, parent)
      end
    end

    def descendant_or_self?(card, candidate)
      node = candidate
      depth = 0
      while node && depth < 50
        return true if node.id == card.id

        node = node.parent
        depth += 1
      end
      false
    end

    def fail!(field, message)
      raise Errors::Validation.new("#{field.to_s.humanize} #{message}", details: { field => [ message ] })
    end
  end
end
