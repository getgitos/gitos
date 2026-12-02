module Api
  module V1
    # Login OAuth con GitHub/Bitbucket sin guardar tokens: ver Oauth::* y OauthHandoff.
    class OauthController < BaseController
      skip_before_action :authenticate!, only: :callback

      def start
        render_result(Oauth::Start.call(user: current_user, provider: params[:provider]))
      end

      def callback
        result = Oauth::Callback.call(provider: params[:provider], state: params[:state], code: params[:code], error: params[:error_description] || params[:error])
        ok = result.success?
        render html: callback_page(ok, ok ? nil : result.error.message), status: ok ? :ok : result.error.status, content_type: "text/html"
      end

      def show
        render_result(Oauth::Pickup.call(user: current_user, id: params[:id]))
      end

      def refresh
        render_result(Oauth::Refresh.call(provider: params[:provider], refresh_token: params[:refresh_token]))
      end

      private

      def callback_page(ok, message)
        title = ok ? "Listo, vuelve a Gitos" : "No se pudo conectar"
        body = ok ? "Tu cuenta quedó conectada. Ya puedes cerrar esta pestaña y volver a la app." : ERB::Util.html_escape(message)
        <<~HTML.html_safe
          <!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
          <title>Gitos · #{title}</title>
          <style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:-apple-system,system-ui,sans-serif;background:#F7F8FB;color:#0B1A3A}
          .c{max-width:420px;padding:32px;text-align:center;background:#fff;border-radius:18px;box-shadow:0 10px 40px -20px rgba(0,0,0,.25)}
          .i{width:56px;height:56px;border-radius:14px;margin:0 auto 16px;display:grid;place-items:center;font-size:28px;color:#fff;background:#{ok ? '#FF5D2C' : '#C0392B'}}
          h1{font-size:22px;margin:0 0 8px}p{margin:0;color:#56617A;line-height:1.5}</style></head>
          <body><div class="c"><div class="i">#{ok ? '✓' : '!'}</div><h1>#{title}</h1><p>#{body}</p></div></body></html>
        HTML
      end
    end
  end
end
