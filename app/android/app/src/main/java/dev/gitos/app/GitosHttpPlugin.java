package dev.gitos.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Plugin nativo de Gitos.
 * - request: HTTP crudo para el protocolo smart-HTTP de git (sin CORS, cuerpos en base64).
 * - secretGet / secretSet: tokens cifrados con AES-GCM usando una llave del Android Keystore
 *   (la llave nunca sale del hardware; las preferencias solo guardan el texto cifrado).
 */
@CapacitorPlugin(name = "GitosHttp")
public class GitosHttpPlugin extends Plugin {
    private final ExecutorService pool = Executors.newCachedThreadPool();
    private static final String KEY_ALIAS = "gitos_secrets_key";
    private static final String PREFS = "gitos_secrets";

    @PluginMethod
    public void request(PluginCall call) {
        pool.execute(() -> {
            HttpURLConnection conn = null;
            try {
                String urlStr = call.getString("url");
                URL url = new URL(urlStr);
                String proto = url.getProtocol();
                if (!"https".equals(proto) && !"http".equals(proto)) {
                    call.reject("URL inválida");
                    return;
                }
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod(call.getString("method", "GET"));
                conn.setConnectTimeout(30000);
                conn.setReadTimeout(120000);
                conn.setUseCaches(false);
                conn.setInstanceFollowRedirects(true);
                JSObject headers = call.getObject("headers", new JSObject());
                Iterator<String> keys = headers.keys();
                while (keys.hasNext()) {
                    String k = keys.next();
                    conn.setRequestProperty(k, headers.getString(k));
                }
                String b64 = call.getString("bodyBase64");
                if (b64 != null && !b64.isEmpty()) {
                    byte[] body = Base64.decode(b64, Base64.NO_WRAP);
                    conn.setDoOutput(true);
                    conn.setFixedLengthStreamingMode(body.length);
                    try (OutputStream os = conn.getOutputStream()) {
                        os.write(body);
                    }
                }
                int code = conn.getResponseCode();
                InputStream is = code >= 400 ? conn.getErrorStream() : conn.getInputStream();
                ByteArrayOutputStream bos = new ByteArrayOutputStream();
                if (is != null) {
                    byte[] buf = new byte[64 * 1024];
                    int n;
                    while ((n = is.read(buf)) > 0) bos.write(buf, 0, n);
                    is.close();
                }
                JSObject h = new JSObject();
                for (Map.Entry<String, List<String>> e : conn.getHeaderFields().entrySet()) {
                    if (e.getKey() == null) continue;
                    h.put(e.getKey().toLowerCase(), String.join(", ", e.getValue()));
                }
                JSObject ret = new JSObject();
                ret.put("url", conn.getURL().toString());
                ret.put("statusCode", code);
                ret.put("statusMessage", conn.getResponseMessage() == null ? "" : conn.getResponseMessage());
                ret.put("headers", h);
                ret.put("bodyBase64", Base64.encodeToString(bos.toByteArray(), Base64.NO_WRAP));
                call.resolve(ret);
            } catch (Exception ex) {
                call.reject(ex.getMessage() == null ? ex.toString() : ex.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    private SecretKey key() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (ks.containsAlias(KEY_ALIAS)) {
            return ((KeyStore.SecretKeyEntry) ks.getEntry(KEY_ALIAS, null)).getSecretKey();
        }
        KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        kg.init(new KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build());
        return kg.generateKey();
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    @PluginMethod
    public void secretGet(PluginCall call) {
        String k = call.getString("key");
        JSObject ret = new JSObject();
        try {
            String stored = prefs().getString(k, null);
            if (stored == null) {
                ret.put("value", null);
            } else {
                byte[] all = Base64.decode(stored, Base64.NO_WRAP);
                Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
                c.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, all, 0, 12));
                byte[] plain = c.doFinal(all, 12, all.length - 12);
                ret.put("value", new String(plain, StandardCharsets.UTF_8));
            }
            call.resolve(ret);
        } catch (Exception ex) {
            ret.put("value", null);
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void secretSet(PluginCall call) {
        String k = call.getString("key");
        String v = call.getString("value");
        try {
            if (v == null) {
                prefs().edit().remove(k).apply();
            } else {
                Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
                c.init(Cipher.ENCRYPT_MODE, key());
                byte[] iv = c.getIV();
                byte[] enc = c.doFinal(v.getBytes(StandardCharsets.UTF_8));
                byte[] all = new byte[iv.length + enc.length];
                System.arraycopy(iv, 0, all, 0, iv.length);
                System.arraycopy(enc, 0, all, iv.length, enc.length);
                prefs().edit().putString(k, Base64.encodeToString(all, Base64.NO_WRAP)).apply();
            }
            call.resolve();
        } catch (Exception ex) {
            call.reject(ex.getMessage());
        }
    }
}
