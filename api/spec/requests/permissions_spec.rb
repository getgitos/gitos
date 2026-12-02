require "rails_helper"

RSpec.describe "Permissions", type: :request do
  let(:owner) { create_user }
  let(:developer) { create_user }
  let(:viewer) { create_user }
  let(:outsider) { create_user }
  let!(:org) { create_org(owner, members: { developer: developer, viewer: viewer }) }
  let!(:project) { create_project(owner, org) }

  it "returns the role and permission list" do
    api_get "/organizations/#{org.id}/permissions", viewer
    expect(json).to eq("organization_id" => org.id, "role" => "viewer", "permissions" => [])

    api_get "/organizations/#{org.id}/permissions", developer
    expect(json["permissions"]).to include("card.create", "card.move", "comment.create")
    expect(json["permissions"]).not_to include("members.manage", "card.delete")
  end

  it "lets a viewer read but not create cards (403)" do
    api_get "/projects/#{project.id}/board", viewer
    expect(response).to have_http_status(:ok)

    api_post "/projects/#{project.id}/cards", viewer, { title: "Nope" }
    expect(response).to have_http_status(:forbidden)
    expect(json["error"]["code"]).to eq("forbidden")
    expect(Card.count).to eq(0)
  end

  it "does not let a developer manage members (403)" do
    api_post "/organizations/#{org.id}/memberships", developer, { email: create_user.email, role: "developer" }
    expect(response).to have_http_status(:forbidden)

    dev_membership = Membership.find_by(user: viewer)
    api_patch "/organizations/#{org.id}/memberships/#{dev_membership.id}", developer, { role: "admin" }
    expect(response).to have_http_status(:forbidden)
  end

  it "returns 404 to non-members" do
    api_get "/organizations/#{org.id}", outsider
    expect(response).to have_http_status(:not_found)
    api_get "/projects/#{project.id}/cards", outsider
    expect(response).to have_http_status(:not_found)
  end

  it "lets the owner add members and invite unknown emails" do
    newbie = create_user
    api_post "/organizations/#{org.id}/memberships", owner, { email: newbie.email, role: "maintainer" }
    expect(response).to have_http_status(:created)
    expect(json["type"]).to eq("membership")
    expect(json["membership"]).to include("role" => "maintainer", "user_id" => newbie.id)

    api_post "/organizations/#{org.id}/memberships", owner, { email: "later@example.com", role: "developer" }
    expect(json["type"]).to eq("invitation")
    token = json["invitation"]["token"]

    later = create_user(email: "later@example.com")
    api_post "/invitations/#{token}/accept", later
    expect(response).to have_http_status(:ok)
    expect(json["role"]).to eq("developer")
    expect(Membership.exists?(organization: org, user: later)).to be(true)
  end

  it "keeps at least one owner and restricts audit logs to admins" do
    owner_membership = Membership.find_by(user: owner, organization: org)
    api_patch "/organizations/#{org.id}/memberships/#{owner_membership.id}", owner, { role: "admin" }
    expect(response).to have_http_status(:unprocessable_content)
    expect(json["error"]["code"]).to eq("last_owner")

    api_get "/organizations/#{org.id}/audit_logs", developer
    expect(response).to have_http_status(:forbidden)
    api_get "/organizations/#{org.id}/audit_logs", owner
    expect(response).to have_http_status(:ok)
    expect(json.map { |a| a["action"] }).to include("organization.created", "project.created")
  end
end
