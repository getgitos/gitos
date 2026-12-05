import type { ReactNode } from 'react'
import { Icon } from './Icon'
import { commitType } from '../lib/cards'
import { t } from '../lib/i18n'

export function Spinner({ dark = true }: { dark?: boolean }) {
  return <span className={`spin ${dark ? 'dark' : ''}`} />
}

export function Empty({ icon = 'folder', title, children }: { icon?: string; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <Icon name={icon} size={32} />
      <h2>{title}</h2>
      {children}
    </div>
  )
}

export function Loading({ text = t('Loading…') }: { text?: string }) {
  return (
    <div className="empty">
      <Spinner />
      <span>{text}</span>
    </div>
  )
}

// wrap: muestra el título completo en varias líneas (detalle) en vez de cortarlo con "…" (listas)
export function CommitSubject({ subject, bold, wrap }: { subject: string; bold?: boolean; wrap?: boolean }) {
  const { type, rest } = commitType(subject)
  return (
    <span className={wrap ? undefined : 'ellipsis'} style={{ flex: 1, fontWeight: bold ? 700 : undefined, overflowWrap: wrap ? 'anywhere' : undefined }}>
      {type && <b className={`type ${type}`}>{type}</b>}
      {type === 'merge' ? subject : rest}
    </span>
  )
}

export function RefPill({ name }: { name: string }) {
  if (name.startsWith('tag: ')) return <span className="pill tag">{name.slice(5)}</span>
  if (name.startsWith('HEAD -> ')) return <span className="pill navy">{name.slice(8)}</span>
  if (name === 'HEAD') return <span className="pill navy">HEAD</span>
  if (name.includes('/')) {
    const isRemote = /^(origin|upstream)\//.test(name)
    if (isRemote) return <span className="pill outline">{name}</span>
  }
  return <span className="pill blue">{name}</span>
}

export function FileStat({ code }: { code: string }) {
  const c = code === '?' ? 'A' : code
  return <span className={`fstat ${code === '?' ? 'A' : code}`}>{c}</span>
}

export function ProviderIcon({ provider, size = 14 }: { provider?: string; size?: number }) {
  if (provider === 'github') return <Icon name="github" size={size} />
  if (provider === 'bitbucket') return <Icon name="bitbucket" size={size} />
  return <Icon name="folder" size={size} />
}

export function PRStatePill({ state }: { state: string }) {
  const map: Record<string, [string, string]> = {
    open: ['green', t('Open')],
    draft: ['', t('Draft')],
    merged: ['blue', t('Merged')],
    closed: ['red', t('Closed')],
  }
  const [cls, label] = map[state] ?? ['', state]
  return <span className={`pill ${cls}`}>{label}</span>
}
