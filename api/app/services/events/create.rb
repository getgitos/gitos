module Events
  # Ingests a git event reported by the client:
  #   1. finds card keys (PROJECTKEY-123, case-insensitive) in the branch name and PR title,
  #   2. upserts links (branch / pull_request / commit / deployment) on those cards,
  #   3. applies enabled rules for the event type (moves the card to the rule's column),
  #   4. logs activity. Returns the affected cards and what happened to each.
  class Create < ApplicationService
    TYPES = Rule::TRIGGERS
    FIELDS = %i[type provider repository branch pr_number pr_url pr_title pr_state sha environment url].freeze
    PR_STATES = { "pr_opened" => "open", "pr_approved" => "approved", "pr_merged" => "merged" }.freeze

    def initialize(user:, project_id:, params:)
      @user = user
      @project_id = project_id
      @params = attrs(params).slice(*FIELDS)
    end

    def call
      project = Access.project!(@user, @project_id)
      authorize!(@user, project.organization_id, "event.create")
      type = @params[:type].to_s
      unless TYPES.include?(type)
        raise Errors::Validation.new("Type must be one of: #{TYPES.join(', ')}", details: { type: [ "is not included in the list" ] })
      end

      keys = extract_keys(project)
      cards = project.cards.where(number: keys.map { |k| k.split("-").last.to_i }).includes(:project).order(:number).to_a
      rule = project.rules.where(trigger: type, enabled: true).order(:id).last

      results = transaction do
        cards.map { |card| apply(project, card, type, rule) }
      end
      { type:, matched_keys: keys, rule_id: rule&.id, results:, cards: cards.map(&:reload) }
    end

    private

    def extract_keys(project)
      text = [ @params[:branch], @params[:pr_title] ].compact.join(" ")
      pattern = /(?<![A-Za-z0-9])#{Regexp.escape(project.key)}-(\d+)(?!\d)/i
      text.scan(pattern).flatten.map { |n| "#{project.key}-#{n.to_i}" }.uniq
    end

    def apply(project, card, type, rule)
      links = links_for(type).filter_map do |attrs|
        link, created, changed = CardLinks::Upsert.call!(card, attrs)
        if created || changed
          record(action: created ? "card.linked" : "card.link_updated", organization: project.organization_id, actor: @user, subject: link, card:,
                 data: { key: card.key, kind: link.kind, repository: link.repository, ref: link.ref, number: link.number, state: link.state, via: "event", event: type })
        end
        link
      end
      record(action: "git.#{type}", organization: project.organization_id, actor: @user, card:, data: { key: card.key }.merge(@params.except(:type).compact))

      from = card.column_id
      moved = false
      if rule && rule.column_id != card.column_id
        Cards::Move.new(user: @user, id: card.id, column_id: rule.column_id, via: { via: "rule", rule_id: rule.id, event: type }).move!(card)
        moved = true
      end
      { card_id: card.id, key: card.key, moved:, from_column_id: from, to_column_id: card.column_id, link_ids: links.map(&:id) }
    end

    def links_for(type)
      p = @params
      base = { provider: p[:provider].presence, repository: p[:repository].presence }
      links = []
      links << base.merge(kind: "branch", ref: p[:branch], url: nil, state: branch_state(type)) if p[:branch].present?
      if p[:pr_number].present?
        links << base.merge(kind: "pull_request", number: p[:pr_number].to_i, url: p[:pr_url].presence, title: p[:pr_title].presence,
                            state: p[:pr_state].presence || PR_STATES[type])
      end
      links << base.merge(kind: "commit", ref: p[:sha]) if type == "commit_pushed" && p[:sha].present?
      if type == "deployed"
        env = p[:environment].presence || "production"
        links << base.merge(kind: "deployment", ref: env, state: "deployed", url: p[:url].presence, title: p[:sha].present? ? "#{env} @ #{p[:sha].first(12)}" : env)
      end
      links.map(&:compact)
    end

    def branch_state(type) = type == "pr_merged" ? "merged" : "active"
  end
end
