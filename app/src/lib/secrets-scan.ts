// Detección de secretos en el diff antes de commitear.
import { t } from './i18n'
const PATTERNS: { name: string; re: RegExp }[] = [
  { name: t('AWS access key'), re: /\b(AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { name: t('GitHub token'), re: /\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36,}\b|\bgithub_pat_[A-Za-z0-9_]{60,}\b/ },
  { name: t('Private key'), re: /-----BEGIN (RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/ },
  { name: t('Slack token'), re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/ },
  { name: t('Anthropic API key'), re: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/ },
  { name: t('OpenAI API key'), re: /\bsk-(proj-)?[A-Za-z0-9]{32,}\b/ },
  { name: t('Google API key'), re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { name: t('Stripe key'), re: /\b(sk|rk)_live_[0-9a-zA-Z]{20,}\b/ },
  { name: t('Bitbucket token'), re: /\bATBB[A-Za-z0-9_=-]{20,}\b|\bATATT[A-Za-z0-9_=-]{20,}\b/ },
  { name: t('Password in URL'), re: /[a-z]+:\/\/[^/\s:@]+:[^/\s:@]{6,}@/i },
  { name: t('Hardcoded secret'), re: /\b(password|passwd|secret|api_key|apikey|access_token|private_key)\s*[:=]\s*["'][^"'\s]{8,}["']/i },
]

export interface SecretHit {
  file: string
  line: number
  kind: string
  excerpt: string
}

export function scanDiff(file: string, diff: string): SecretHit[] {
  const hits: SecretHit[] = []
  let newLine = 0
  for (const raw of diff.split('\n')) {
    const h = raw.match(/^@@ -\d+(?:,\d+)? \+(\d+)/)
    if (h) {
      newLine = +h[1]
      continue
    }
    if (raw.startsWith('+++')) continue
    if (raw.startsWith('+')) {
      for (const p of PATTERNS) {
        if (p.re.test(raw)) {
          const excerpt = raw.slice(1).trim()
          hits.push({ file, line: newLine, kind: p.name, excerpt: excerpt.length > 90 ? excerpt.slice(0, 90) + '…' : excerpt })
          break
        }
      }
      newLine++
    } else if (!raw.startsWith('-')) newLine++
  }
  return hits
}
