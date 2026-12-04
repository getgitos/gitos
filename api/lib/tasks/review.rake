# Datos de ejemplo para la cuenta de revisión de las tiendas (Google Play / App Store).
# La cuenta la crea una persona desde la app (así la contraseña nunca pasa por aquí);
# esta tarea solo le arma una organización con un tablero. Idempotente.
#
#   bin/rails review:seed                      # review@getgitos.com
#   bin/rails review:seed EMAIL=otra@dominio   # otra cuenta ya registrada
namespace :review do
  desc "Carga un tablero de ejemplo en la cuenta de revisión de las tiendas"
  task seed: :environment do
    email = ENV.fetch("EMAIL", "review@getgitos.com").downcase
    user = User.find_by(email:) or abort("No existe #{email}: regístrala primero desde la app")

    ok = ->(result) { result.failure? ? abort("review:seed falló: #{result.error.message} #{result.error.details}") : result.value }

    org = Organization.find_by(slug: "gitos-review") ||
          ok.(Organizations::Create.call(user:, params: { name: "Gitos Review", slug: "gitos-review" }))
    project = org.projects.find_by(key: "DEMO")

    unless project
      project = ok.(Projects::Create.call(user:, organization_id: org.id,
        params: { name: "Mobile App", key: "DEMO", description: "Sample project for app review", color: "#FF6A3D" }))
      ok.(Repositories::Create.call(user:, project_id: project.id, params: {
        provider: "github", full_name: "getgitos/sample-app", clone_url: "https://github.com/getgitos/sample-app.git",
        default_branch: "main", html_url: "https://github.com/getgitos/sample-app"
      }))

      cols = project.columns.index_by(&:git_state)
      { "branch_created" => "in_progress", "pr_opened" => "in_review", "pr_merged" => "merged" }.each do |trigger, state|
        ok.(Rules::Create.call(user:, project_id: project.id, params: { name: "#{trigger} → #{cols[state].name}", trigger:, column_id: cols[state].id }))
      end

      sprint = ok.(Sprints::Create.call(user:, project_id: project.id, params: {
        name: "Sprint 1", goal: "First public release", starts_on: Date.current - 2, ends_on: Date.current + 12, state: "active"
      }))

      [
        { title: "Onboarding screens", kind: "feature", priority: "high", state: "in_progress", labels: %w[mobile ui], estimate: 5 },
        { title: "Offline mode for the board", kind: "feature", priority: "medium", state: "todo", labels: %w[mobile], estimate: 8 },
        { title: "Fix crash when opening an empty repository", kind: "bug", priority: "urgent", state: "in_review", labels: %w[bug], estimate: 2 },
        { title: "Dark mode polish", kind: "chore", priority: "low", state: "ready", labels: %w[ui], estimate: 1 },
        { title: "Release notes for 0.1.0", kind: "chore", priority: "medium", state: "merged", labels: %w[docs], estimate: 1 }
      ].each_with_index do |c, i|
        card = ok.(Cards::Create.call(user:, project_id: project.id, params: {
          title: c[:title], kind: c[:kind], priority: c[:priority], column_id: cols[c[:state]].id,
          assignee_id: user.id, labels: c[:labels], estimate: c[:estimate], sprint_id: sprint.id,
          description: "Sample card for app review.", start_on: Date.current + i - 2, due_on: Date.current + i + 4
        }))
        ok.(Comments::Create.call(user:, card_id: card.id, params: { body: "Looks good, ready for QA." })) if i == 2
      end
    end

    puts "review:seed OK: #{email} org=#{org.slug} project=#{project.key} cards=#{project.cards.count}"
  end
end
