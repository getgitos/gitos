// Actualizaciones automáticas desde https://downloads.getgitos.com/desktop (bucket R2).
// Windows y Linux (AppImage, deb, rpm) se actualizan solos. En macOS Squirrel exige una app
// firmada; mientras no lo esté, solo avisamos y abrimos la descarga.
import { app, dialog, ipcMain, shell } from 'electron'
import { autoUpdater } from 'electron-updater'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const DOWNLOADS = 'https://getgitos.com/#download'
const EVERY = 6 * 60 * 60 * 1000

// Idioma de los diálogos: el que eligió el usuario en la app (Ajustes → Apariencia). La app lo
// manda al arrancar y al cambiarlo; se guarda para el próximo inicio. Inglés por defecto.
let lang: 'en' | 'es' = 'en'
const langFile = () => path.join(app.getPath('userData'), 'lang.json')
try {
  lang = JSON.parse(readFileSync(langFile(), 'utf8')) === 'es' ? 'es' : 'en'
} catch { /* primer inicio */ }
ipcMain.handle('setLang', (_e, l: string) => {
  lang = l === 'es' ? 'es' : 'en'
  try {
    writeFileSync(langFile(), JSON.stringify(lang))
  } catch { /* sin disco */ }
})
const tr = (en: string, es: string) => (lang === 'es' ? es : en)

export function setupUpdates() {
  if (!app.isPackaged || process.env.GITOS_NO_UPDATES) return
  // En Linux solo el AppImage o los paquetes instalados saben actualizarse; el tar.gz no.
  if (process.platform === 'linux' && !process.env.APPIMAGE && !app.getPath('exe').startsWith('/opt/')) return

  const mac = process.platform === 'darwin'
  autoUpdater.autoDownload = !mac
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.logger = null

  autoUpdater.on('error', (e) => console.warn('[updates]', e?.message ?? e))

  autoUpdater.on('update-available', async (info) => {
    if (!mac) return
    const r = await dialog.showMessageBox({
      type: 'info',
      message: tr(`A new version of Gitos is available (${info.version})`, `Hay una versión nueva de Gitos (${info.version})`),
      detail: tr(`You have ${app.getVersion()}. Download it and install it over the current one.`, `Tienes la ${app.getVersion()}. Descárgala e instálala sobre la actual.`),
      buttons: [tr('Download', 'Descargar'), tr('Later', 'Más tarde')],
      defaultId: 0,
      cancelId: 1,
    })
    if (r.response === 0) shell.openExternal(DOWNLOADS)
  })

  autoUpdater.on('update-downloaded', async (info) => {
    const r = await dialog.showMessageBox({
      type: 'info',
      message: tr(`Gitos ${info.version} is ready`, `Gitos ${info.version} está lista`),
      detail: tr('It will be installed when you quit the app. Restart now?', 'Se instalará al cerrar la app. ¿Reiniciar ahora?'),
      buttons: [tr('Restart', 'Reiniciar'), tr('On quit', 'Al cerrar')],
      defaultId: 0,
      cancelId: 1,
    })
    if (r.response === 0) autoUpdater.quitAndInstall()
  })

  const check = () => autoUpdater.checkForUpdates().catch((e) => console.warn('[updates]', e?.message ?? e))
  setTimeout(check, 10_000)
  setInterval(check, EVERY)
}
