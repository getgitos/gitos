require "rails_helper"

RSpec.describe "Saved repositories (sync across devices)", type: :request do
  let(:user) { create_user }
  let(:other) { create_user }

  it "upserts by clone_url and lists only the user's repos" do
    api_post "/me/repositories", user, { clone_url: "https://github.com/ncaves/gitos.git/", provider: "github", full_name: "ncaves/gitos" }
    expect(response).to have_http_status(:ok)
    expect(json).to include("clone_url" => "https://github.com/ncaves/gitos.git", "name" => "gitos", "provider" => "github")

    api_post "/me/repositories", user, { clone_url: "https://github.com/ncaves/gitos.git", default_branch: "main" }
    expect(json["default_branch"]).to eq("main")
    expect(user.saved_repositories.count).to eq(1)

    api_post "/me/repositories", other, { clone_url: "git@bitbucket.org:team/app.git", provider: "bitbucket" }
    api_get "/me/repositories", user
    expect(json.map { _1["full_name"] }).to eq([ "ncaves/gitos" ])
  end

  it "rejects URLs with embedded credentials or local paths" do
    api_post "/me/repositories", user, { clone_url: "https://ghp_secret@github.com/ncaves/gitos.git" }
    expect(response).to have_http_status(:unprocessable_content)
    api_post "/me/repositories", user, { clone_url: "/Users/me/code/gitos" }
    expect(response).to have_http_status(:unprocessable_content)
    expect(SavedRepository.count).to eq(0)
  end

  it "only deletes the owner's entries" do
    repo = SavedRepositories::Upsert.call(user:, params: { clone_url: "https://github.com/a/b.git" }).value
    api_delete "/me/repositories/#{repo.id}", other
    expect(response).to have_http_status(:not_found)
    api_delete "/me/repositories/#{repo.id}", user
    expect(response).to have_http_status(:no_content)
  end

  it "requires auth" do
    get "/api/v1/me/repositories"
    expect(response).to have_http_status(:unauthorized)
  end
end
