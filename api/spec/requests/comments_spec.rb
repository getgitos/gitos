require "rails_helper"

RSpec.describe "Comments and notifications", type: :request do
  let(:owner) { create_user(github_login: "olga") }
  let(:developer) { create_user(email: "dev.one@example.com") }
  let(:outsider) { create_user(github_login: "mallory") }
  let!(:org) { create_org(owner, members: { developer: developer }) }
  let!(:project) { create_project(owner, org) }
  let!(:card) { Cards::Create.call(user: owner, project_id: project.id, params: { title: "Discuss" }).value }

  it "notifies mentioned members (by github login or email handle), not outsiders or the author" do
    outsider
    api_post "/cards/#{card.id}/comments", developer, { body: "@Olga please check. cc @dev.one @mallory `@olga in code`" }
    expect(response).to have_http_status(:created)
    expect(json["author"]["id"]).to eq(developer.id)

    expect(Notification.where(kind: "mentioned").pluck(:user_id)).to eq([ owner.id ])

    api_get "/notifications", owner, params: { unread: "true" }
    expect(json.size).to eq(1)
    expect(json.first).to include("kind" => "mentioned", "read" => false)
    expect(json.first["card"]).to include("key" => card.key)
    expect(response.headers["X-Unread-Count"]).to eq("1")

    api_patch "/notifications/#{json.first['id']}/read", owner
    expect(json["read"]).to be(true)
    api_get "/notifications", owner, params: { unread: "true" }
    expect(json).to eq([])
  end

  it "does not re-notify on edit and only lets the author edit" do
    comment = Comments::Create.call(user: developer, card_id: card.id, params: { body: "hi @olga" }).value
    api_patch "/comments/#{comment.id}", developer, { body: "hi again @olga" }
    expect(response).to have_http_status(:ok)
    expect(json["edited_at"]).to be_present
    expect(Notification.where(user: owner, kind: "mentioned").count).to eq(1)

    api_patch "/comments/#{comment.id}", owner, { body: "hijack" }
    expect(response).to have_http_status(:forbidden)
  end

  it "notifies on assignment and supports read_all" do
    api_patch "/cards/#{card.id}", owner, { assignee_id: developer.id }
    expect(Notification.where(user: developer, kind: "assigned").count).to eq(1)

    api_post "/notifications/read_all", developer
    expect(json["updated"]).to eq(1)
    expect(developer.notifications.unread.count).to eq(0)
  end
end
