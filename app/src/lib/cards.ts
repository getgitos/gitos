// Claves de tarea (RKM-123) en ramas, títulos de PR y mensajes.
export const CARD_KEY_RE = /\b([A-Z][A-Z0-9]{1,9})-(\d+)\b/gi

export function findCardKeys(text: string | null | undefined, projectKey?: string): string[] {
  if (!text) return []
  const out = new Set<string>()
  for (const m of text.matchAll(CARD_KEY_RE)) {
    const key = `${m[1].toUpperCase()}-${m[2]}`
    if (!projectKey || m[1].toUpperCase() === projectKey.toUpperCase()) out.add(key)
  }
  return [...out]
}

export function branchNameFor(key: string, title: string, kind = 'feat') {
  const slug = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)
  const prefix = kind === 'bug' ? 'fix' : kind === 'chore' ? 'chore' : 'feat'
  return `${prefix}/${key.toLowerCase()}-${slug}`
}

const TYPES = ['feat', 'fix', 'refactor', 'test', 'docs', 'chore', 'perf', 'build', 'ci', 'style', 'revert', 'feature', 'hotfix']
export function commitType(subject: string): { type: string | null; rest: string } {
  const m = subject.match(/^(\w+)(\([^)]*\))?!?:\s*(.*)$/)
  if (m && TYPES.includes(m[1].toLowerCase())) return { type: m[1].toLowerCase().replace('feature', 'feat').replace('hotfix', 'fix'), rest: m[3] }
  if (/^Merge /.test(subject)) return { type: 'merge', rest: subject }
  return { type: null, rest: subject }
}
