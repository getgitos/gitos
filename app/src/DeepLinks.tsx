// Enlaces gitos:// (iOS/Android): «Abrir en Gitos» desde el navegador, correos o Slack.
//   gitos://clone?url=https://github.com/org/repo.git  → pantalla Clonar con la URL lista
//   gitos://card/RKM-12                                  → detalle de la tarea
//   gitos://prs/42                                       → detalle del PR en el repo actual
// Un enlace nunca ejecuta acciones solo: abre la pantalla y el usuario confirma.
import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Capacitor } from '@capacitor/core'

const ALLOWED = /^\/(repos|card\/[A-Z][A-Z0-9]*-\d+|prs(\/\d+)?|issues(\/\d+)?|board|history|changes|branches)$/

export function linkToRoute(raw: string): string | null {
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    return null
  }
  if (u.protocol !== 'gitos:') return null
  const path = '/' + [u.host, u.pathname.replace(/^\/+/, '')].filter(Boolean).join('/')
  if (path === '/clone') {
    const repo = u.searchParams.get('url') ?? ''
    if (!/^(https:\/\/|git@|ssh:\/\/)/.test(repo)) return '/repos?tab=clone'
    return `/repos?tab=clone&url=${encodeURIComponent(repo)}`
  }
  return ALLOWED.test(path) ? path : null
}

export function DeepLinks() {
  const nav = useNavigate()
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    let off: (() => void) | undefined
    import('@capacitor/app').then(({ App }) => {
      App.addListener('appUrlOpen', ({ url }) => {
        const route = linkToRoute(url)
        if (route) nav(route)
      }).then((h) => (off = () => h.remove()))
    })
    return () => off?.()
  }, [nav])
  return null
}
