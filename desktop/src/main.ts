import { app, BrowserWindow, dialog, ipcMain, safeStorage, shell } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { handlers } from './handlers'
import { clone, repoRootForDelete } from './git'
import { setupUpdates } from './updates'

const DEV_URL = process.env.GITOS_DEV_URL // p. ej. http://localhost:5190

// Linux: el AppImage no puede usar el sandbox SUID de Chromium (Ubuntu 24.04 además limita
// los user namespaces), así que arranca sin él. El .deb/.rpm sí lo instala bien configurado.
if (process.platform === 'linux' && process.env.APPIMAGE) app.commandLine.appendSwitch('no-sandbox')
const ICON = path.join(__dirname, '..', 'build', 'icon.png')

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: 'Gitos',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    ...(process.platform === 'linux' ? { icon: ICON, autoHideMenuBar: true } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  if (DEV_URL) win.loadURL(DEV_URL)
  else win.loadFile(path.join(__dirname, '..', 'ui', 'index.html'))
}

// Motor git por IPC
ipcMain.handle('git', async (event, method: string, args: unknown[]) => {
  if (method === 'clone') {
    const [url, dir, auth] = args as [string, string, any]
    return clone(url, dir, auth, (p) => event.sender.send('git:progress', p))
  }
  // En la app el repo va a la papelera del sistema: se puede recuperar.
  if (method === 'deleteRepo') return shell.trashItem(await repoRootForDelete(args[0] as string))
  const fn = handlers[method]
  if (!fn) throw new Error(`método desconocido ${method}`)
  return fn(...args)
})

ipcMain.handle('pickDirectory', async () => {
  const r = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] })
  return r.canceled ? null : r.filePaths[0]
})

ipcMain.handle('openExternal', (_e, url: string) => {
  if (/^https?:/.test(url)) shell.openExternal(url)
})

// Secretos cifrados con el llavero del sistema (Keychain / DPAPI / libsecret).
// En un Linux sin llavero (sin GNOME Keyring ni KWallet) no hay cifrado disponible:
// se guardan en un archivo que solo puede leer tu usuario.
const secretsFile = () => path.join(app.getPath('userData'), 'secrets.bin')
const plainFile = () => path.join(app.getPath('userData'), 'secrets.json')
const canEncrypt = () => {
  try {
    return safeStorage.isEncryptionAvailable()
  } catch {
    return false
  }
}
async function readSecrets(): Promise<Record<string, string>> {
  try {
    if (canEncrypt()) return JSON.parse(safeStorage.decryptString(await fs.readFile(secretsFile())))
  } catch { /* sigue abajo */ }
  try {
    return JSON.parse(await fs.readFile(plainFile(), 'utf8'))
  } catch {
    return {}
  }
}
async function writeSecrets(all: Record<string, string>) {
  if (canEncrypt()) {
    await fs.writeFile(secretsFile(), safeStorage.encryptString(JSON.stringify(all)))
    await fs.rm(plainFile(), { force: true })
  } else await fs.writeFile(plainFile(), JSON.stringify(all), { mode: 0o600 })
}
ipcMain.handle('secrets:get', async (_e, key: string) => (await readSecrets())[key] ?? null)
ipcMain.handle('secrets:set', async (_e, key: string, value: string | null) => {
  const all = await readSecrets()
  if (value === null) delete all[key]
  else all[key] = value
  await writeSecrets(all)
})

app.whenReady().then(() => {
  createWindow()
  setupUpdates()
  app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && createWindow())
})
app.on('window-all-closed', () => process.platform !== 'darwin' && app.quit())
