import { initials } from './format'

const BG = ['#FFE5DB', '#E7F3FE', '#D7F5E9', '#FFF2C7', '#FFDEEB', '#F0F0F0']
export function Avatar({ name, url, size = 'sm', solid }: { name?: string | null; url?: string | null; size?: 'xs' | 'sm' | 'md'; solid?: boolean }) {
  const cls = size === 'md' ? 'avatar' : `avatar ${size}`
  const bg = solid ? undefined : BG[(name ?? '').split('').reduce((s, c) => s + c.charCodeAt(0), 0) % BG.length]
  return (
    <span className={cls} style={solid ? undefined : { background: bg, color: '#363636' }} title={name ?? undefined}>
      {url ? <img src={url} alt="" /> : initials(name)}
    </span>
  )
}
