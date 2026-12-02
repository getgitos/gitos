import Foundation
import Security
import Capacitor

/// Plugin nativo de Gitos.
/// - `request`: HTTP crudo para el protocolo smart-HTTP de git (sin CORS). Respuestas chicas en base64;
///   las grandes (packfiles) quedan en un archivo temporal que JS lee en trozos con `readChunk`.
/// - `secretGet` / `secretSet`: tokens de GitHub/Bitbucket en el Keychain del dispositivo,
///   accesibles solo con el equipo desbloqueado y sin sincronizar con iCloud.
@objc(GitosHttpPlugin)
public class GitosHttpPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "GitosHttpPlugin"
    public let jsName = "GitosHttp"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readChunk", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "release", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "secretGet", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "secretSet", returnType: CAPPluginReturnPromise),
    ]

    private lazy var session: URLSession = {
        let cfg = URLSessionConfiguration.ephemeral
        cfg.timeoutIntervalForRequest = 120
        cfg.timeoutIntervalForResource = 60 * 30
        cfg.httpCookieStorage = nil
        cfg.urlCache = nil
        return URLSession(configuration: cfg)
    }()

    // MARK: HTTP

    @objc func request(_ call: CAPPluginCall) {
        guard let urlString = call.getString("url"), let url = URL(string: urlString),
              let scheme = url.scheme?.lowercased(), scheme == "https" || scheme == "http" else {
            call.reject("URL inválida")
            return
        }
        var req = URLRequest(url: url)
        req.httpMethod = call.getString("method") ?? "GET"
        if let headers = call.getObject("headers") {
            for (k, v) in headers { req.setValue("\(v)", forHTTPHeaderField: k) }
        }
        if let b64 = call.getString("bodyBase64"), !b64.isEmpty {
            req.httpBody = Data(base64Encoded: b64)
        }
        session.downloadTask(with: req) { location, response, error in
            if let error = error {
                call.reject(error.localizedDescription)
                return
            }
            guard let http = response as? HTTPURLResponse else {
                call.reject("Respuesta inválida")
                return
            }
            var headers: [String: String] = [:]
            for (k, v) in http.allHeaderFields { headers["\(k)".lowercased()] = "\(v)" }
            var ret: [String: Any] = [
                "url": http.url?.absoluteString ?? urlString,
                "statusCode": http.statusCode,
                "statusMessage": HTTPURLResponse.localizedString(forStatusCode: http.statusCode),
                "headers": headers,
            ]
            do {
                let size = (location.flatMap { try? FileManager.default.attributesOfItem(atPath: $0.path)[.size] as? Int }) ?? 0
                if let location = location, size > Self.inlineMax {
                    let name = Self.bodyPrefix + UUID().uuidString
                    try FileManager.default.moveItem(at: location, to: Self.tmpDir.appendingPathComponent(name))
                    ret["bodyFile"] = name
                    ret["bodySize"] = size
                } else {
                    ret["bodyBase64"] = (location.flatMap { try? Data(contentsOf: $0) } ?? Data()).base64EncodedString()
                }
                call.resolve(ret)
            } catch {
                call.reject(error.localizedDescription)
            }
        }.resume()
    }

    private static let bodyPrefix = "gitos-body-"
    private static let inlineMax = 512 * 1024
    private static var tmpDir: URL { FileManager.default.temporaryDirectory }

    /// Solo archivos creados por `request` dentro del directorio temporal de la app.
    private func bodyURL(_ call: CAPPluginCall) -> URL? {
        guard let name = call.getString("file"), name.hasPrefix(Self.bodyPrefix), !name.contains("/"), !name.contains("..") else { return nil }
        let url = Self.tmpDir.appendingPathComponent(name)
        return FileManager.default.fileExists(atPath: url.path) ? url : nil
    }

    @objc func readChunk(_ call: CAPPluginCall) {
        guard let url = bodyURL(call), let handle = try? FileHandle(forReadingFrom: url) else {
            call.reject("Archivo temporal inválido")
            return
        }
        defer { try? handle.close() }
        let offset = UInt64(call.getDouble("offset") ?? Double(call.getInt("offset") ?? 0))
        let length = call.getInt("length") ?? (1 << 20)
        do {
            try handle.seek(toOffset: offset)
            let data = try handle.read(upToCount: length) ?? Data()
            call.resolve(["base64": data.base64EncodedString()])
        } catch {
            call.reject(error.localizedDescription)
        }
    }

    @objc func release(_ call: CAPPluginCall) {
        if let url = bodyURL(call) { try? FileManager.default.removeItem(at: url) }
        call.resolve()
    }

    // MARK: Keychain

    private let service = "dev.gitos.app.secrets"

    private func baseQuery(_ key: String) -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key,
        ]
    }

    @objc func secretGet(_ call: CAPPluginCall) {
        guard let key = call.getString("key") else { call.reject("Falta key"); return }
        var q = baseQuery(key)
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: AnyObject?
        let status = SecItemCopyMatching(q as CFDictionary, &out)
        if status == errSecSuccess, let data = out as? Data, let value = String(data: data, encoding: .utf8) {
            call.resolve(["value": value])
        } else {
            call.resolve(["value": NSNull()])
        }
    }

    @objc func secretSet(_ call: CAPPluginCall) {
        guard let key = call.getString("key") else { call.reject("Falta key"); return }
        SecItemDelete(baseQuery(key) as CFDictionary)
        guard let value = call.getString("value") else { call.resolve(); return }
        var q = baseQuery(key)
        q[kSecValueData as String] = Data(value.utf8)
        q[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        let status = SecItemAdd(q as CFDictionary, nil)
        if status == errSecSuccess { call.resolve() } else { call.reject("Keychain \(status)") }
    }
}

/// Bridge que registra los plugins propios de la app.
public class GitosBridgeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(GitosHttpPlugin())
    }
}
