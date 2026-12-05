// Aviso de versión nueva en iOS/Android. Las de escritorio ya lo tienen con electron-updater.
// Lee https://downloads.getgitos.com/mobile.json (lo publica desktop/scripts/publish-r2.sh):
//   { "ios": { "version": "0.1.1", "url": "https://apps.apple.com/app/id6843182199" },
//     "android": { "version": "0.1.1", "url": "https://downloads.getgitos.com/android/Gitos.apk" } }
// En Android, si la instaló Google Play el aviso abre Play: el APK de descargas va firmado con
// otra llave y no se instalaría encima.
// Si la versión publicada es mayor que la instalada, ofrece abrir el enlace. «Más tarde» calla
// esa versión por un día. Se revisa al abrir la app y al volver a ella.
import { useEffect, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { Buffer } from 'buffer'
import { GitosHttp } from './lib/git/native-http'
import { openExternal } from './lib/platform'
import { Modal } from './ui/Modal'
import { t } from './lib/i18n'

const MANIFEST = 'https://downloads.getgitos.com/mobile.json'
const SNOOZE = 24 * 60 * 60 * 1000
const KEY = 'gitos.updateSnooze'

type Offer = { current: string; version: string; url: string }

export function isNewer(a: string, b: string) {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0)
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0)
  }
  return false
}

function snoozed(version: string) {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null')
    return s?.version === version && Date.now() - s.at < SNOOZE
  } catch {
    return false
  }
}

async function check(): Promise<Offer | null> {
  const platform = Capacitor.getPlatform() as 'ios' | 'android'
  const { App } = await import('@capacitor/app')
  const { version: current } = await App.getInfo()
  // R2 no manda CORS: se pide por el plugin nativo, igual que git.
  const res = await GitosHttp.request({ url: `${MANIFEST}?t=${Date.now()}`, method: 'GET', headers: { 'cache-control': 'no-cache' } })
  if (res.statusCode !== 200 || !res.bodyBase64) return null
  const entry = JSON.parse(Buffer.from(res.bodyBase64, 'base64').toString('utf8'))?.[platform]
  if (!entry?.version || !/^https:\/\//.test(entry.url ?? '')) return null
  if (!isNewer(entry.version, current) || snoozed(entry.version)) return null
  let url = entry.url
  if (platform === 'android') {
    const from = await GitosHttp.installer().then((r) => r.package).catch(() => null)
    if (from === 'com.android.vending') url = 'https://play.google.com/store/apps/details?id=dev.gitos.app'
  }
  return { current, version: entry.version, url }
}

export function UpdateNotice() {
  const [offer, setOffer] = useState<Offer | null>(null)

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    const run = () => check().then((o) => o && setOffer(o)).catch((e) => console.warn('[updates]', e?.message ?? e))
    const first = setTimeout(run, 3000)
    let off: (() => void) | undefined
    import('@capacitor/app').then(({ App }) =>
      App.addListener('appStateChange', ({ isActive }) => isActive && run()).then((h) => (off = () => h.remove())),
    )
    return () => {
      clearTimeout(first)
      off?.()
    }
  }, [])

  if (!offer) return null
  const later = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ version: offer.version, at: Date.now() }))
    } catch {}
    setOffer(null)
  }
  return (
    <Modal
      title={t('A new version of Gitos is available')}
      onClose={later}
      footer={
        <>
          <button className="btn" onClick={later}>
            {t('Later')}
          </button>
          <button className="btn primary" onClick={() => (openExternal(offer.url), setOffer(null))}>
            {t('Update')}
          </button>
        </>
      }
    >
      <p>
        {t('Version {version} is available. You have {current}.', { version: offer.version, current: offer.current })}
      </p>
    </Modal>
  )
}
