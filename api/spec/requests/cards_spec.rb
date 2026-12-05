require "rails_helper"

RSpec.describe "Cards", type: :request do
  let(:owner) { create_user }
  let(:developer) { create_user }
  let!(:org) { create_org(owner, members: { developer: developer }) }
  let!(:project) { create_project(owner, org, key: "RKM") }
  let(:columns) { project.columns.to_a }

  it "seeds the default columns on project creation" do
    expect(columns.map(&:name)).to eq([ "To do", "In progress", "In review", "Ready for main", "In main", "Deployed" ])
    expect(columns.map(&:git_state)).to eq(%w[todo in_progress in_review ready merged deployed])
  end

  it "names the default columns in Spanish when the app asks for it" do
    api_post "/organizations/#{org.id}/projects", owner, { name: "Pagos", key: "PAG", locale: "es" }
    expect(response).to have_http_status(:created)
    names = Project.find_by!(key: "PAG").columns.order(:position).pluck(:name)
    expect(names).to eq([ "Por hacer", "En desarrollo", "En revisión", "Listo para main", "En main", "Desplegado" ])
  end

  it "creates cards with sequential keys per project" do
    api_post "/projects/#{project.id}/cards", developer, { title: "First", labels: [ "ui", "ui", " api " ], assignee_id: owner.id }
    expect(response).to have_http_status(:created)
    expect(json).to include("key" => "RKM-1", "number" => 1, "column_id" => columns.first.id, "reporter_id" => developer.id, "labels" => %w[ui api])

    api_post "/projects/#{project.id}/cards", developer, { title: "Second", kind: "bug", priority: "urgent" }
    expect(json["key"]).to eq("RKM-2")

    other = create_project(owner, org, key: "OPS")
    api_post "/projects/#{other.id}/cards", developer, { title: "Other" }
    expect(json["key"]).to eq("OPS-1")

    expect(Notification.where(user: owner, kind: "assigned").count).to eq(1)
  end

  it "validates fields with 422" do
    api_post "/projects/#{project.id}/cards", developer, { title: "", kind: "nope" }
    expect(response).to have_http_status(:unprocessable_content)
    expect(json["error"]["details"].keys).to include("title", "kind")

    api_post "/projects/#{project.id}/cards", developer, { title: "x", assignee_id: create_user.id }
    expect(response).to have_http_status(:unprocessable_content)
    expect(json["error"]["details"]).to have_key("assignee_id")
  end

  it "shows, finds by key, lists with filters, updates and deletes" do
    parent = Cards::Create.call(user: owner, project_id: project.id, params: { title: "Epic", kind: "epic" }).value
    child = Cards::Create.call(user: owner, project_id: project.id, params: { title: "Sub", parent_id: parent.id, labels: [ "api" ], assignee_id: developer.id }).value

    api_get "/cards/#{parent.id}", developer
    expect(json["subtasks"].map { |c| c["key"] }).to eq([ child.key ])

    api_get "/cards/by_key/rkm-2", developer
    expect(json["id"]).to eq(child.id)
    expect(json["parent"]).to include("id" => parent.id, "key" => "RKM-1")

    api_get "/projects/#{project.id}/cards", developer, params: { label: "api" }
    expect(json.map { |c| c["id"] }).to eq([ child.id ])
    expect(response.headers["X-Total-Count"]).to eq("1")

    api_get "/projects/#{project.id}/cards", developer, params: { mine: "true" }
    expect(json.map { |c| c["id"] }).to eq([ child.id ])

    api_get "/projects/#{project.id}/cards", developer, params: { q: "epi", per_page: 1, page: 1 }
    expect(json.map { |c| c["id"] }).to eq([ parent.id ])

    api_patch "/cards/#{child.id}", developer, { title: "Sub renamed", estimate: 3, due_on: "2026-12-31" }
    expect(response).to have_http_status(:ok)
    expect(json).to include("title" => "Sub renamed", "estimate" => 3, "due_on" => "2026-12-31")

    api_delete "/cards/#{child.id}", developer
    expect(response).to have_http_status(:forbidden)
    api_delete "/cards/#{child.id}", owner
    expect(response).to have_http_status(:no_content)
    expect(Card.exists?(child.id)).to be(false)
  end

  it "moves a card between columns and logs the activity" do
    card = Cards::Create.call(user: owner, project_id: project.id, params: { title: "Move me" }).value
    target = columns[2]

    api_patch "/cards/#{card.id}/move", developer, { column_id: target.id, position: 0.5 }
    expect(response).to have_http_status(:ok)
    expect(json).to include("column_id" => target.id, "position" => 0.5)

    api_get "/cards/#{card.id}/activities", developer
    moved = json.find { |a| a["action"] == "card.moved" }
    expect(moved["data"]).to include("from_column_id" => columns[0].id, "to_column_id" => target.id)

    other_project = create_project(owner, org, key: "OPS")
    api_patch "/cards/#{card.id}/move", developer, { column_id: other_project.columns.first.id }
    expect(response).to have_http_status(:unprocessable_content)
  end

  it "returns the board with ordered cards" do
    a = Cards::Create.call(user: owner, project_id: project.id, params: { title: "A" }).value
    b = Cards::Create.call(user: owner, project_id: project.id, params: { title: "B", position: 0.1 }).value

    api_get "/projects/#{project.id}/board", developer
    first = json["columns"].first
    expect(first["cards"].map { |c| c["id"] }).to eq([ b.id, a.id ])
    expect(first["cards_count"]).to eq(2)
    expect(json["columns"].size).to eq(6)
  end

  it "prevents duplicate links on a card" do
    card = Cards::Create.call(user: owner, project_id: project.id, params: { title: "Linked" }).value
    body = { kind: "pull_request", provider: "github", repository: "acme/app", number: 7, url: "https://github.com/acme/app/pull/7", state: "open" }
    api_post "/cards/#{card.id}/links", developer, body
    expect(response).to have_http_status(:created)
    api_post "/cards/#{card.id}/links", developer, body.merge(state: "merged")
    expect(response).to have_http_status(:unprocessable_content)
    expect(json["error"]["code"]).to eq("duplicate")
  end
end
