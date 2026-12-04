import { app, BrowserWindow, dialog, ipcMain, safeStorage, shell } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { handlers } from './handlers'
import { clone, repoRootForDelete } from './git'

const DEV_URL = process.env.GITOS_DEV_URL // p. ej. http://localhost:5190

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: 'Gitos',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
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

// Secretos cifrados con el llavero del sistema (Keychain / DPAPI)
const secretsFile = () => path.join(app.getPath('userData'), 'secrets.bin')
async function readSecrets(): Promise<Record<string, string>> {
  try {
    const buf = await fs.readFile(secretsFile())
    return JSON.parse(safeStorage.decryptString(buf))
  } catch {
    return {}
  }
}
ipcMain.handle('secrets:get', async (_e, key: string) => (await readSecrets())[key] ?? null)
ipcMain.handle('secrets:set', async (_e, key: string, value: string | null) => {
  const all = await readSecrets()
  if (value === null) delete all[key]
  else all[key] = value
  await fs.writeFile(secretsFile(), safeStorage.encryptString(JSON.stringify(all)))
})

app.whenReady().then(() => {
  createWindow()
  app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && createWindow())
})
app.on('window-all-closed', () => process.platform !== 'darwin' && app.quit())
