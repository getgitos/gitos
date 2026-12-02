# Clients: capacitor://localhost (mobile), http://localhost:* (dev), app:// (electron).
# Auth is a Bearer token (no cookies), so any origin is allowed for /api/*.
Rails.application.config.middleware.insert_before 0, Rack::Cors do
  allow do
    origins "*"
    resource "/api/*",
      headers: :any,
      expose: %w[Authorization X-Total-Count X-Page X-Per-Page X-Unread-Count],
      methods: %i[get post put patch delete options head],
      max_age: 600
  end
end
