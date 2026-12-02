# Demo data. Idempotent: re-running reuses the demo user/org/project.
# Test credentials: demo@gitos.dev / gitos-demo-123 (also teammate@gitos.dev, viewer@gitos.dev)

def ok!(result)
  raise "Seed failed: #{result.error.message} #{result.error.details}" if result.failure?

  result.value
end

PASSWORD = "gitos-demo-123"

demo = User.find_or_create_by!(email: "demo@gitos.dev") do |u|
  u.name = "Demo User"
  u.password = PASSWORD
  u.github_login = "demo"
end
dev = User.find_or_create_by!(email: "teammate@gitos.dev") do |u|
  u.name = "Tina Teammate"
  u.password = PASSWORD
  u.github_login = "tina"
end
viewer = User.find_or_create_by!(email: "viewer@gitos.dev") do |u|
  u.name = "Victor Viewer"
  u.password = PASSWORD
end

org = Organization.find_by(slug: "rankmi") || ok!(Organizations::Create.call(user: demo, params: { name: "Rankmi", slug: "rankmi" }))
ok!(Memberships::Create.call(user: demo, organization_id: org.id, params: { email: dev.email, role: "developer" })) unless org.memberships.exists?(user: dev)
ok!(Memberships::Create.call(user: demo, organization_id: org.id, params: { email: viewer.email, role: "viewer" })) unless org.memberships.exists?(user: viewer)
unless org.invitations.exists?(email: "newcomer@gitos.dev")
  ok!(Memberships::Create.call(user: demo, organization_id: org.id, params: { email: "newcomer@gitos.dev", role: "developer" }))
end

project = org.projects.find_by(key: "RKM")
unless project
  project = ok!(Projects::Create.call(user: demo, organization_id: org.id,
    params: { name: "Rankmi Platform", key: "RKM", description: "Core platform work", color: "#6E56CF" }))
  ok!(Repositories::Create.call(user: demo, project_id: project.id, params: {
    provider: "github", full_name: "rankmi/platform", clone_url: "git@github.com:rankmi/platform.git",
    default_branch: "main", html_url: "https://github.com/rankmi/platform"
  }))

  cols = project.columns.index_by(&:git_state)
  { "branch_created" => "in_progress", "pr_opened" => "in_review", "pr_approved" => "ready",
    "pr_merged" => "merged", "deployed" => "deployed" }.each do |trigger, state|
    ok!(Rules::Create.call(user: demo, project_id: project.id, params: { name: "#{trigger} → #{cols[state].name}", trigger:, column_id: cols[state].id }))
  end

  sprint = ok!(Sprints::Create.call(user: demo, project_id: project.id, params: {
    name: "Sprint 1", goal: "Ship the board MVP", starts_on: Date.current - 3, ends_on: Date.current + 11, state: "active"
  }))

  cards = [
    { title: "Board view with drag & drop", kind: "feature", priority: "high", git_state: "in_progress", assignee: demo, labels: %w[frontend board], estimate: 5 },
    { title: "Login rate limiting", kind: "chore", priority: "medium", git_state: "in_review", assignee: dev, labels: %w[backend security], estimate: 2 },
    { title: "Crash when branch name has emoji", kind: "bug", priority: "urgent", git_state: "todo", assignee: dev, labels: %w[bug git], estimate: 1 },
    { title: "Gantt timeline", kind: "epic", priority: "medium", git_state: "todo", assignee: nil, labels: %w[planning], estimate: 13 },
    { title: "Spike: Bitbucket PR API", kind: "spike", priority: "low", git_state: "ready", assignee: demo, labels: %w[research], estimate: 3 },
    { title: "Notifications endpoint", kind: "feature", priority: "medium", git_state: "deployed", assignee: dev, labels: %w[backend], estimate: 3 }
  ].each_with_index.map do |c, i|
    ok!(Cards::Create.call(user: demo, project_id: project.id, params: {
      title: c[:title], kind: c[:kind], priority: c[:priority], column_id: cols[c[:git_state]].id,
      assignee_id: c[:assignee]&.id, labels: c[:labels], estimate: c[:estimate], sprint_id: sprint.id,
      description: "Seeded card **#{i + 1}**.", start_on: Date.current + i - 2, due_on: Date.current + i + 5
    }))
  end

  ok!(Cards::Create.call(user: demo, project_id: project.id, params: {
    title: "Timeline: zoom levels", parent_id: cards[3].id, column_id: cols["todo"].id, labels: %w[planning]
  }))

  ok!(Events::Create.call(user: dev, project_id: project.id, params: {
    type: "pr_opened", provider: "github", repository: "rankmi/platform", branch: "chore/#{cards[1].key.downcase}-rate-limit",
    pr_number: 42, pr_url: "https://github.com/rankmi/platform/pull/42", pr_title: "#{cards[1].key}: rate limit login"
  }))

  ok!(Comments::Create.call(user: demo, card_id: cards[1].id, params: { body: "@tina looks good, can you add a spec for the 429?" }))
end

puts "Seeded: org=#{org.slug} project=#{project.key} cards=#{project.cards.count} users=demo@gitos.dev,teammate@gitos.dev,viewer@gitos.dev (password #{PASSWORD})"
