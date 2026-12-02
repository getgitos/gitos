class CardBlueprint < Blueprinter::Base
  identifier :id
  fields :key, :number, :project_id, :title, :kind, :priority, :column_id, :position,
         :assignee_id, :reporter_id, :labels, :estimate, :start_on, :due_on,
         :sprint_id, :parent_id, :created_at, :updated_at
  association :assignee, blueprint: UserBlueprint
  field(:links_count) { |card, _| card.links.size }
  field(:links_summary) do |card, _|
    links = card.links.to_a
    prs = links.select(&:kind_pull_request?)
    {
      branches: links.count(&:kind_branch?),
      pull_requests: prs.size,
      open_pull_requests: prs.count { |l| %w[open draft approved].include?(l.state) },
      merged_pull_requests: prs.count { |l| l.state == "merged" },
      deployments: links.count(&:kind_deployment?)
    }
  end

  # Card + all its links (timeline / events).
  view :with_links do
    association :links, blueprint: CardLinkBlueprint
  end

  # Full card (show/create/update/move).
  view :detail do
    include_view :with_links
    field :description
    association :reporter, blueprint: UserBlueprint
    association :parent, blueprint: CardBlueprint, view: :reference
    association :subtasks, blueprint: CardBlueprint
    field(:comments_count) { |card, _| card.comments.size }
  end

  view :reference do
    excludes :assignee, :links_count, :links_summary, :labels, :estimate, :start_on, :due_on, :sprint_id, :parent_id, :position, :reporter_id, :created_at, :updated_at
  end
end
