require "rails_helper"

RSpec.describe "Me", type: :request do
  let(:owner) { create_user }
  let(:admin) { create_user }
  let(:developer) { create_user }

  it "deletes the account, its solo orgs and hands shared orgs to the next member" do
    solo = create_org(owner, name: "Solo")
    shared = create_org(owner, name: "Shared", members: { developer: developer, admin: admin })
    project = create_project(owner, shared, key: "SHR")
    card = Cards::Create.call(user: owner, project_id: project.id, params: { title: "Mine", assignee_id: owner.id }).value
    token = token_for(owner)

    delete "/api/v1/me", headers: { "Authorization" => "Bearer #{token}" }
    expect(response).to have_http_status(:no_content)

    expect(User.exists?(owner.id)).to be(false)
    expect(Organization.exists?(solo.id)).to be(false)
    expect(Organization.exists?(shared.id)).to be(true)
    expect(Membership.find_by(organization: shared, user: admin).role).to eq("owner")
    expect(Membership.find_by(organization: shared, user: developer).role).to eq("developer")
    expect(card.reload).to have_attributes(reporter_id: nil, assignee_id: nil)

    get "/api/v1/me", headers: { "Authorization" => "Bearer #{token}" }
    expect(response).to have_http_status(:unauthorized)
  end

  it "keeps the existing owner when another owner remains" do
    org = create_org(owner, members: { owner: admin, developer: developer })
    api_delete "/me", owner
    expect(response).to have_http_status(:no_content)
    expect(Membership.find_by(organization: org, user: developer).role).to eq("developer")
  end
end
