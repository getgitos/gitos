module ApiHelpers
  def json = JSON.parse(response.body)

  def create_user(name: "User #{SecureRandom.hex(3)}", email: nil, password: "secret-pass-1", github_login: nil)
    User.create!(name:, email: email || "#{SecureRandom.hex(4)}@example.com", password:, github_login:)
  end

  def token_for(user) = Auth::Tokens.issue!(user)

  def auth(user) = { "Authorization" => "Bearer #{token_for(user)}", "Content-Type" => "application/json" }

  def api_get(path, user, params: {}) = get("/api/v1#{path}", params:, headers: auth(user))
  def api_post(path, user, body = {}) = post("/api/v1#{path}", params: body.to_json, headers: auth(user))
  def api_patch(path, user, body = {}) = patch("/api/v1#{path}", params: body.to_json, headers: auth(user))
  def api_delete(path, user) = delete("/api/v1#{path}", headers: auth(user))

  # Org owned by `owner` with extra members { role => user }.
  def create_org(owner, name: "Acme", members: {})
    org = Organizations::Create.call(user: owner, params: { name: }).value
    members.each { |role, user| Membership.create!(organization_id: org.id, user:, role: role.to_s) }
    Organization.find(org.id)
  end

  def create_project(owner, org, key: "RKM")
    Projects::Create.call(user: owner, organization_id: org.id, params: { name: "Project #{key}", key: }).value
  end
end

RSpec.configure { |c| c.include ApiHelpers, type: :request }
