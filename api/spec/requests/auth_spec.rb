require "rails_helper"

RSpec.describe "Auth", type: :request do
  let(:headers) { { "Content-Type" => "application/json" } }

  it "signs up, returns a token and stores only its digest" do
    post "/api/v1/auth/signup", params: { name: "Ana", email: "Ana@Example.com", password: "password123" }.to_json, headers: headers
    expect(response).to have_http_status(:created)
    expect(json["token"]).to be_present
    expect(json["user"]).to include("name" => "Ana", "email" => "ana@example.com")
    expect(ApiToken.last.token_digest).to eq(Digest::SHA256.hexdigest(json["token"]))
    expect(ApiToken.where(token_digest: json["token"])).to be_empty
  end

  it "rejects duplicate emails and short passwords with 422" do
    create_user(email: "dup@example.com")
    post "/api/v1/auth/signup", params: { name: "X", email: "DUP@example.com", password: "short" }.to_json, headers: headers
    expect(response).to have_http_status(:unprocessable_content)
    expect(json["error"]["code"]).to eq("validation_failed")
    expect(json["error"]["details"].keys).to include("email", "password")
  end

  it "logs in, uses the token, and logs out" do
    create_user(email: "bob@example.com", password: "password123")
    post "/api/v1/auth/login", params: { email: "bob@example.com", password: "password123" }.to_json, headers: headers
    expect(response).to have_http_status(:ok)
    token = json["token"]
    bearer = headers.merge("Authorization" => "Bearer #{token}")

    get "/api/v1/me", headers: bearer
    expect(response).to have_http_status(:ok)
    expect(json["email"]).to eq("bob@example.com")

    patch "/api/v1/me", params: { github_login: "bobgh", name: "Bobby" }.to_json, headers: bearer
    expect(json).to include("github_login" => "bobgh", "name" => "Bobby")

    delete "/api/v1/auth/logout", headers: bearer
    expect(response).to have_http_status(:no_content)
    get "/api/v1/me", headers: bearer
    expect(response).to have_http_status(:unauthorized)
  end

  it "rejects bad credentials and missing tokens with 401" do
    create_user(email: "bob@example.com", password: "password123")
    post "/api/v1/auth/login", params: { email: "bob@example.com", password: "nope" }.to_json, headers: headers
    expect(response).to have_http_status(:unauthorized)
    expect(json["error"]["code"]).to eq("invalid_credentials")

    get "/api/v1/me"
    expect(response).to have_http_status(:unauthorized)
    expect(json["error"]).to include("code" => "unauthorized")
  end

  it "serves health without auth" do
    get "/api/v1/health"
    expect(response).to have_http_status(:ok)
    expect(json["status"]).to eq("ok")
  end
end
