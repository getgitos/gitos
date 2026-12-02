import { Capacitor } from '@capacitor/core'
import { native } from './git/remote-engine'

export const isNativeMobile = () => Capacitor.isNativePlatform()
export const isDesktop = () => !!native()
export const platformName = () =>
  native()?.platform === 'darwin' ? 'macOS' : native()?.platform === 'win32' ? 'Windows' : native() ? 'Linux' : isNativeMobile() ? Capacitor.getPlatform() : 'web'

export function openExternal(url: string) {
  const n = native()
  if (n) return n.openExternal(url)
  window.open(url, '_blank', 'noopener')
}
