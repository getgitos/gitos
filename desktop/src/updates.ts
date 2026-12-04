// Actualizaciones automáticas desde https://downloads.getgitos.com/desktop (bucket R2).
// Windows y Linux (AppImage, deb, rpm) se actualizan solos. En macOS Squirrel exige una app
// firmada; mientras no lo esté, solo avisamos y abrimos la descarga.
import { app, dialog, shell } from 'electron'
import { autoUpdater } from 'electron-updater'

const DOWNLOADS = 'https://getgitos.com/#download'
const EVERY = 6 * 60 * 60 * 1000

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
      message: `Hay una versión nueva de Gitos (${info.version})`,
      detail: `Tienes la ${app.getVersion()}. Descárgala e instálala sobre la actual.`,
      buttons: ['Descargar', 'Más tarde'],
      defaultId: 0,
      cancelId: 1,
    })
    if (r.response === 0) shell.openExternal(DOWNLOADS)
  })

  autoUpdater.on('update-downloaded', async (info) => {
    const r = await dialog.showMessageBox({
      type: 'info',
      message: `Gitos ${info.version} está lista`,
      detail: 'Se instalará al cerrar la app. ¿Reiniciar ahora?',
      buttons: ['Reiniciar', 'Al cerrar'],
      defaultId: 0,
      cancelId: 1,
    })
    if (r.response === 0) autoUpdater.quitAndInstall()
  })

  const check = () => autoUpdater.checkForUpdates().catch((e) => console.warn('[updates]', e?.message ?? e))
  setTimeout(check, 10_000)
  setInterval(check, EVERY)
}
