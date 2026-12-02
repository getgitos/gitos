require "net/http"

# Configuración y llamadas HTTP de los proveedores OAuth (GitHub y Bitbucket).
# Las credenciales de las apps OAuth vienen de ENV; nunca se guardan tokens de usuarios.
module OauthProviders
  IDS = %w[github bitbucket].freeze

  CONFIG = {
    "github" => {
      authorize: "https://github.com/login/oauth/authorize",
      token: "https://github.com/login/oauth/access_token",
      scope: "repo read:org workflow",
      id_env: "GITHUB_OAUTH_CLIENT_ID",
      secret_env: "GITHUB_OAUTH_CLIENT_SECRET",
    },
    "bitbucket" => {
      authorize: "https://bitbucket.org/site/oauth2/authorize",
      token: "https://bitbucket.org/site/oauth2/access_token",
      scope: nil, # los permisos se fijan en el consumer de Bitbucket
      id_env: "BITBUCKET_OAUTH_KEY",
      secret_env: "BITBUCKET_OAUTH_SECRET",
    },
  }.freeze

  module_function

  def config!(provider)
    raise Errors::NotFound.new("Unknown provider") unless IDS.include?(provider.to_s)

    c = CONFIG.fetch(provider.to_s)
    id = ENV[c[:id_env]].presence
    secret = ENV[c[:secret_env]].presence
    raise Errors::Unavailable.new("#{provider.to_s.capitalize} OAuth is not configured on this server", code: "oauth_not_configured") unless id && secret

    c.merge(client_id: id, client_secret: secret)
  end

  def callback_url(provider)
    "#{ENV.fetch('PUBLIC_API_URL', 'https://api.getgitos.com').delete_suffix('/')}/api/v1/oauth/#{provider}/callback"
  end

  def authorize_url(provider, state)
    c = config!(provider)
    q = { client_id: c[:client_id], response_type: "code", state:, redirect_uri: callback_url(provider), scope: c[:scope] }.compact
    q.delete(:redirect_uri) if provider.to_s == "bitbucket" # Bitbucket usa el callback del consumer
    "#{c[:authorize]}?#{q.to_query}"
  end

  # Devuelve { "access_token", "refresh_token"?, "expires_in"?, "scope"? } o levanta Errors::BadRequest.
  def exchange_code(provider, code)
    params = { grant_type: "authorization_code", code: }
    params[:redirect_uri] = callback_url(provider) if provider.to_s == "github"
    token_request(provider, params)
  end

  def refresh(provider, refresh_token)
    token_request(provider, { grant_type: "refresh_token", refresh_token: })
  end

  def token_request(provider, params)
    c = config!(provider)
    uri = URI(c[:token])
    req = Net::HTTP::Post.new(uri, "Accept" => "application/json")
    if provider.to_s == "github"
      req.set_form_data(params.merge(client_id: c[:client_id], client_secret: c[:client_secret]))
    else
      req.basic_auth(c[:client_id], c[:client_secret])
      req.set_form_data(params)
    end
    res = Net::HTTP.start(uri.host, uri.port, use_ssl: true, open_timeout: 10, read_timeout: 15) { |h| h.request(req) }
    body = JSON.parse(res.body) rescue {}
    if !res.is_a?(Net::HTTPSuccess) || body["access_token"].blank?
      raise Errors::BadRequest.new(body["error_description"].presence || body["error"].presence || "Token exchange failed (#{res.code})", code: "oauth_exchange_failed")
    end

    body.slice("access_token", "refresh_token", "expires_in", "scope", "token_type")
  end
end
