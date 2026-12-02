require "rails_helper"

RSpec.describe "Git events", type: :request do
  let(:owner) { create_user }
  let(:developer) { create_user }
  let!(:org) { create_org(owner, members: { developer: developer }) }
  let!(:project) { create_project(owner, org, key: "RKM") }
  let(:cols) { project.columns.index_by(&:git_state) }
  let!(:card) { Cards::Create.call(user: owner, project_id: project.id, params: { title: "Feature" }).value }

  before do
    Rules::Create.call(user: owner, project_id: project.id, params: { trigger: "branch_created", column_id: cols["in_progress"].id })
    Rules::Create.call(user: owner, project_id: project.id, params: { trigger: "pr_opened", column_id: cols["in_review"].id })
    Rules::Create.call(user: owner, project_id: project.id, params: { trigger: "pr_merged", column_id: cols["merged"].id, enabled: false })
  end

  it "links the branch and moves the card per the rule (case-insensitive key)" do
    api_post "/projects/#{project.id}/events", developer, { type: "branch_created", repository: "acme/app", branch: "feature/rkm-1-login" }
    expect(response).to have_http_status(:ok)
    expect(json["matched_keys"]).to eq([ "RKM-1" ])
    expect(json["results"].first).to include("moved" => true, "to_column_id" => cols["in_progress"].id)
    expect(card.reload.column_id).to eq(cols["in_progress"].id)
    expect(card.links.pluck(:kind, :ref)).to eq([ [ "branch", "feature/rkm-1-login" ] ])
  end

  it "upserts PR links without duplicates and applies pr_opened" do
    2.times do
      api_post "/projects/#{project.id}/events", developer, {
        type: "pr_opened", repository: "acme/app", branch: "feature/RKM-1", pr_number: 12,
        pr_url: "https://github.com/acme/app/pull/12", pr_title: "RKM-1 Login"
      }
    end
    expect(card.reload.column_id).to eq(cols["in_review"].id)
    pr = card.links.find_by(kind: "pull_request")
    expect(pr).to have_attributes(number: 12, state: "open", title: "RKM-1 Login")
    expect(card.links.count).to eq(2)
    expect(json["cards"].first["links"].size).to eq(2)
    expect(Activity.where(card_id: card.id, action: "card.moved").count).to eq(1)
  end

  it "ignores disabled rules but still updates link state" do
    api_post "/projects/#{project.id}/events", developer, { type: "pr_merged", repository: "acme/app", pr_number: 12, pr_title: "RKM-1 done" }
    expect(json["results"].first["moved"]).to be(false)
    expect(card.reload.column_id).to eq(cols["todo"].id)
    expect(card.links.find_by(kind: "pull_request").state).to eq("merged")
  end

  it "ignores keys of other projects and returns no cards when nothing matches" do
    api_post "/projects/#{project.id}/events", developer, { type: "branch_created", branch: "feature/OPS-1-x", repository: "acme/app" }
    expect(json["matched_keys"]).to eq([])
    expect(json["cards"]).to eq([])
  end

  it "rejects unknown types and viewers" do
    api_post "/projects/#{project.id}/events", developer, { type: "exploded" }
    expect(response).to have_http_status(:unprocessable_content)

    viewer = create_user
    Membership.create!(organization: org, user: viewer, role: "viewer")
    api_post "/projects/#{project.id}/events", viewer, { type: "branch_created", branch: "rkm-1" }
    expect(response).to have_http_status(:forbidden)
  end
end
