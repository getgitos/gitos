require "rails_helper"

RSpec.describe "OAuth login (GitHub/Bitbucket) without storing tokens", type: :request do
  let(:user) { create_user }
  let(:other) { create_user }

  around do |ex|
    env = { "GITHUB_OAUTH_CLIENT_ID" => "gh-id", "GITHUB_OAUTH_CLIENT_SECRET" => "gh-secret",
            "BITBUCKET_OAUTH_KEY" => "bb-key", "BITBUCKET_OAUTH_SECRET" => "bb-secret" }
    old = env.keys.to_h { [ _1, ENV[_1] ] }
    env.each { ENV[_1] = _2 }
    ex.run
  ensure
    old.each { ENV[_1] = _2 }
  end

  def start(provider = "github", as: user)
    api_post "/oauth/#{provider}/start", as
    json
  end

  it "builds the authorize URL with state, scopes and our callback" do
    body = start
    uri = URI(body["authorize_url"])
    q = Rack::Utils.parse_query(uri.query)
    expect(uri.host).to eq("github.com")
    expect(q).to include("client_id" => "gh-id", "scope" => "repo read:org workflow", "redirect_uri" => "https://api.getgitos.com/api/v1/oauth/github/callback")
    expect(OauthHandoff.find(body["id"]).state).to eq(q["state"])
  end

  it "exchanges the code, hands the token over once and deletes it" do
    body = start
    state = OauthHandoff.find(body["id"]).state
    allow(OauthProviders).to receive(:exchange_code).with("github", "the-code").and_return("access_token" => "gho_abc", "scope" => "repo")

    api_get "/oauth/handoffs/#{body['id']}", user
    expect(json["status"]).to eq("pending")

    get "/api/v1/oauth/github/callback", params: { code: "the-code", state: }
    expect(response).to have_http_status(:ok)
    expect(response.body).to include("Listo, vuelve a Gitos")
    expect(OauthHandoff.find(body["id"]).payload).not_to include("gho_abc")

    api_get "/oauth/handoffs/#{body['id']}", other
    expect(response).to have_http_status(:not_found)

    api_get "/oauth/handoffs/#{body['id']}", user
    expect(json).to include("status" => "ready", "access_token" => "gho_abc")
    expect(OauthHandoff.count).to eq(0)
  end

  it "reports a denied authorization and rejects unknown or reused states" do
    body = start("bitbucket")
    state = OauthHandoff.find(body["id"]).state
    get "/api/v1/oauth/bitbucket/callback", params: { state:, error: "access_denied" }
    expect(response).to have_http_status(:bad_request)
    expect(response.media_type).to eq("text/html")

    api_get "/oauth/handoffs/#{body['id']}", user
    expect(json).to include("status" => "error", "error" => "access_denied")

    get "/api/v1/oauth/bitbucket/callback", params: { state:, code: "x" }
    expect(response).to have_http_status(:not_found)
  end

  it "expires handoffs" do
    body = start
    OauthHandoff.find(body["id"]).update!(expires_at: 1.minute.ago)
    api_get "/oauth/handoffs/#{body['id']}", user
    expect(response).to have_http_status(:not_found)
    expect(OauthHandoff.count).to eq(0)
  end

  it "refreshes Bitbucket tokens statelessly" do
    allow(OauthProviders).to receive(:refresh).with("bitbucket", "r1").and_return("access_token" => "new", "refresh_token" => "r2", "expires_in" => 7200)
    api_post "/oauth/bitbucket/refresh", user, { refresh_token: "r1" }
    expect(json).to include("access_token" => "new", "refresh_token" => "r2")
    api_post "/oauth/github/refresh", user, { refresh_token: "r1" }
    expect(response).to have_http_status(:bad_request)
  end

  it "says when the server has no OAuth app configured" do
    ENV.delete("GITHUB_OAUTH_CLIENT_ID")
    api_post "/oauth/github/start", user
    expect(response).to have_http_status(:service_unavailable)
    expect(json.dig("error", "code")).to eq("oauth_not_configured")
  end

  it "requires auth to start or pick up" do
    post "/api/v1/oauth/github/start"
    expect(response).to have_http_status(:unauthorized)
  end
end
