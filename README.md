# Gitos

Cliente git con tablero integrado (estilo GitKraken) para **macOS, Windows, iOS y Android**, con backend propio en Rails.

- **Tus llaves se quedan contigo.** Los tokens de GitHub/Bitbucket se guardan solo en el equipo: Keychain/DPAPI vía `safeStorage` (escritorio), Keychain (iOS) y AES-GCM con llave del Android Keystore. El backend nunca los recibe.
- **Tu servidor.** Usuarios, organizaciones, roles, tableros, tarjetas, sprints, reglas y auditoría viven en `api/` (Rails 8), desplegable donde quieras.
- **Mover la tarjeta mueve el código.** Pasar una tarjeta a «En desarrollo» ofrece crear la rama; a «En revisión», abrir el PR. Los eventos de git (rama, PR, merge, deploy) mueven las tarjetas cuya clave (`RKM-12`) aparece en la rama o el título.

Lista completa de funcionalidades y estado: [FEATURES.md](FEATURES.md).

## Estructura

| Carpeta | Qué es |
|---|---|
| `app/` | UI (Vite + React + TS). La misma app corre en Electron, en el navegador (desarrollo) y en Capacitor (iOS/Android). |
| `desktop/` | Electron: motor git con el `git` del sistema, IPC, secretos cifrados y un *bridge* HTTP para desarrollar en el navegador. |
| `api/` | Rails 8 API: auth por token, organizaciones, permisos, tableros, eventos de git. Ver `api/README.md` y `api/API.md`. |
| `design/` | Template de diseño original (pantallas `.dc.html` y design system). |

### Motores git
- **Escritorio** (`desktop/src/git.ts`): `git` del sistema. Soporta todo: rebase interactivo, cherry-pick, revert, blame, reflog, stage por hunk, terminal, firma GPG/SSH según tu config.
- **Móvil** (`app/src/lib/git/iso-engine.ts`): isomorphic-git sobre un FS en IndexedDB. El protocolo smart-HTTP pasa por el plugin nativo `GitosHttp` (`ios/App/App/GitosHttpPlugin.swift`, `android/.../GitosHttpPlugin.java`) porque GitHub/Bitbucket no envían cabeceras CORS. Rebase, cherry-pick, revert, blame y reflog quedan para escritorio.

## Desarrollo

Requisitos: Node 22+, Ruby 3.3+ con Bundler, git.

```bash
# 1. Backend (puerto 3090)
cd api && bundle install && bin/rails db:prepare db:seed && bin/rails server -p 3090
```

```bash
# 2. Bridge git para usar el motor de escritorio desde el navegador (puerto 5191)
cd desktop && npm install && npm run bridge
```

```bash
# 3. UI (puerto 5190)
cd app && npm install && npx vite --port 5190
```

Usuarios de prueba del seed: `demo@gitos.dev` (owner), `teammate@gitos.dev` (developer), `viewer@gitos.dev` (viewer); la contraseña está en `api/db/seeds.rb`.

El bridge solo escucha en `127.0.0.1` y exige la cabecera `x-gitos-token` (`GITOS_BRIDGE_TOKEN`, por defecto `gitos-dev`; cámbialo si compartes la máquina). En producción no se usa: Electron habla por IPC.

## Builds

### Escritorio
```bash
cd desktop && npm run dist:mac    # dmg + zip en desktop/release
```
```bash
cd desktop && npm run dist:win    # instalador NSIS + zip
```
Sin certificados la app sale sin firmar: en macOS ábrela con clic derecho → Abrir la primera vez; para distribuir, configura `CSC_LINK`/`CSC_KEY_PASSWORD` (Developer ID) y notarización.

### iOS
```bash
cd app && npm run build:desktop && npx cap sync ios && npx cap open ios
```
En Xcode elige tu equipo de firma y corre en el simulador o en tu iPhone.

### Android
```bash
cd app && npm run build:desktop && npx cap sync android && npx cap open android
```
O por consola, usando el JDK de Android Studio:
```bash
cd app/android && JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home" ./gradlew assembleDebug
```

### Servidor
La app pregunta la URL del backend en Ajustes → Servidor (por defecto `http://localhost:3090`).

Producción: API **https://api.getgitos.com** y landing **https://getgitos.com** (`landing/`). Coolify aircaves, proyecto `gitos`: app `gitos-api` (Dockerfile en `api/`, build desde `getgitos/gitos` rama `main` (repo público), auto-deploy al mergear en main) y Postgres `gitos-db` interno, en el servidor AlevelMCPs (`2.31.210.12`). Los dominios viejos `gitos-api.aircaves.com` y `gitos.aircaves.com` siguen activos como alias para apps ya instaladas. Variables: `DATABASE_URL`, `SECRET_KEY_BASE`. Las migraciones corren solas al arrancar; el seed de demo **no** corre en producción: crea tu cuenta desde la app («Crear cuenta»).

## Enlaces `gitos://`
- `gitos://clone?url=https://github.com/org/repo.git` abre Clonar con la URL lista.
- `gitos://card/RKM-12`, `gitos://prs/42`, `gitos://issues/7`, `gitos://board`.

Un enlace solo abre la pantalla: clonar, mergear o empujar siempre lo confirma el usuario.

## Licencia

MIT — ver [LICENSE](LICENSE).
