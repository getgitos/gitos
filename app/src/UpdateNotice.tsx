// Aviso de versión nueva en iOS/Android. Las de escritorio ya lo tienen con electron-updater.
// Lee https://downloads.getgitos.com/mobile.json (lo publica desktop/scripts/publish-r2.sh):
//   { "ios": { "version": "0.1.1", "url": "https://apps.apple.com/app/id6843182199" },
//     "android": { "version": "0.1.1", "url": "https://downloads.getgitos.com/android/Gitos.apk" },
//     "apk": { "version": "0.1.2", "url": "https://downloads.getgitos.com/android/Gitos.apk" } }
// «android» es lo que ya entrega Google Play y «apk» lo que hay en descargas. Si la instaló Play,
// solo mira «android» y el aviso abre Play (el APK va firmado con otra llave y no se instalaría
// encima); así no avisa de una versión que Play todavía está revisando.
// Si la versión publicada es mayor que la instalada, ofrece abrir el enlace. Cualquiera de los dos
// botones calla esa versión por un día. Se revisa al abrir la app y al volver a ella, como mucho
// cada 6 horas.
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
const EVERY = 6 * 60 * 60 * 1000
const CHECKED = 'gitos.updateCheckedAt'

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
  const manifest = JSON.parse(Buffer.from(res.bodyBase64, 'base64').toString('utf8')) ?? {}
  let entry = manifest[platform]
  let url: string | undefined = entry?.url
  if (platform === 'android') {
    const from = await GitosHttp.installer().then((r) => r.package).catch(() => null)
    if (from === 'com.android.vending') url = 'https://play.google.com/store/apps/details?id=dev.gitos.app'
    else if (manifest.apk) (entry = manifest.apk), (url = entry.url)
  }
  if (!entry?.version || !/^https:\/\//.test(url ?? '')) return null
  if (!isNewer(entry.version, current) || snoozed(entry.version)) return null
  return { current, version: entry.version, url: url! }
}

export function UpdateNotice() {
  const [offer, setOffer] = useState<Offer | null>(null)

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    const run = () => {
      try {
        if (Date.now() - Number(localStorage.getItem(CHECKED) || 0) < EVERY) return
        localStorage.setItem(CHECKED, String(Date.now()))
      } catch {}
      check().then((o) => o && setOffer(o)).catch((e) => console.warn('[updates]', e?.message ?? e))
    }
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
          <button className="btn primary" onClick={() => (openExternal(offer.url), later())}>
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
