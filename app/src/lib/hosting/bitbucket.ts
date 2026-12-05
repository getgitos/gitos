import { t } from '../i18n'
import type {
  Check, CreatePRInput, HostRepo, HostUser, HostingProvider, Issue, PRComment, PRFile, PRReview, PullRequest, Release, TimelineEvent,
} from './types'

const API = 'https://api.bitbucket.org/2.0'

const user = (u: any): HostUser => ({
  login: u?.nickname || u?.username || u?.display_name || 'desconocido',
  name: u?.display_name,
  avatarUrl: u?.links?.avatar?.href,
})

export interface BitbucketCreds {
  username: string // nombre de usuario de Bitbucket
  email?: string // email de Atlassian (para API tokens)
  token: string
  tokenType: 'api_token' | 'app_password' | 'oauth'
  refreshToken?: string // OAuth: los access tokens de Bitbucket duran 2 h
  expiresAt?: number // OAuth: epoch ms
}

type Refresher = (refreshToken: string) => Promise<{ access_token: string; refresh_token?: string; expires_in?: number }>
const MARGIN = 15 * 60_000

export class BitbucketProvider implements HostingProvider {
  id = 'bitbucket' as const
  label = 'Bitbucket'
  /** Lo configura el store: el refresco pasa por la API de Gitos (que tiene el secreto de la app OAuth). */
  static refresher?: Refresher
  private refreshing?: Promise<void>

  constructor(private c: BitbucketCreds, private onChange?: (c: BitbucketCreds) => void) {}

  gitAuth() {
    if (this.c.tokenType === 'oauth') return { username: 'x-token-auth', password: this.c.token }
    return this.c.tokenType === 'api_token'
      ? { username: 'x-bitbucket-api-token-auth', password: this.c.token }
      : { username: this.c.username, password: this.c.token }
  }

  async ensureFresh() {
    if (this.c.tokenType !== 'oauth' || !this.c.refreshToken || !BitbucketProvider.refresher) return
    if (this.c.expiresAt && this.c.expiresAt - Date.now() > MARGIN) return
    this.refreshing ??= (async () => {
      try {
        const t = await BitbucketProvider.refresher!(this.c.refreshToken!)
        this.c = { ...this.c, token: t.access_token, refreshToken: t.refresh_token || this.c.refreshToken, expiresAt: Date.now() + (t.expires_in ?? 7200) * 1000 }
        this.onChange?.(this.c)
      } finally {
        this.refreshing = undefined
      }
    })()
    await this.refreshing
  }

  private authHeader() {
    if (this.c.tokenType === 'oauth') return `Bearer ${this.c.token}`
    const id = this.c.tokenType === 'api_token' ? this.c.email || this.c.username : this.c.username
    return 'Basic ' + btoa(`${id}:${this.c.token}`)
  }

  private async req<T = any>(path: string, init: RequestInit & { text?: boolean } = {}): Promise<T> {
    await this.ensureFresh().catch((e) => {
      if (!this.c.expiresAt || this.c.expiresAt < Date.now()) throw new Error(t('Bitbucket: could not refresh the session ({error}). Reconnect the account.', { error: e?.message ?? e }))
    })
    const res = await fetch(path.startsWith('http') ? path : API + path, {
      ...init,
      headers: {
        Authorization: this.authHeader(),
        Accept: init.text ? 'text/plain' : 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init.headers || {}),
      },
    })
    if (!res.ok) {
      const j = await res.json().catch(() => ({}))
      throw new Error(`Bitbucket ${res.status}: ${j.error?.message || res.statusText}`)
    }
    if (res.status === 204) return undefined as T
    return (init.text ? res.text() : res.json()) as Promise<T>
  }

  private async paged<T = any>(path: string, max = 300): Promise<T[]> {
    const out: T[] = []
    let next: string | undefined = path + (path.includes('?') ? '&' : '?') + 'pagelen=50'
    while (next && out.length < max) {
      const page: any = await this.req(next)
      out.push(...(page.values ?? []))
      next = page.next
    }
    return out
  }

  private repo(r: any): HostRepo {
    const clone = r.links?.clone ?? []
    const https = clone.find((c: any) => c.name === 'https')?.href?.replace(/\/\/[^@]+@/, '//')
    return {
      provider: 'bitbucket',
      fullName: r.full_name,
      name: r.slug ?? r.name,
      owner: r.workspace?.slug ?? r.full_name.split('/')[0],
      description: r.description || undefined,
      private: r.is_private,
      defaultBranch: r.mainbranch?.name ?? 'main',
      cloneUrl: https ?? `https://bitbucket.org/${r.full_name}.git`,
      sshUrl: clone.find((c: any) => c.name === 'ssh')?.href,
      htmlUrl: r.links?.html?.href ?? `https://bitbucket.org/${r.full_name}`,
      updatedAt: r.updated_on,
    }
  }

  private pr(repo: string, p: any): PullRequest {
    const state = p.state === 'MERGED' ? 'merged' : p.state === 'DECLINED' || p.state === 'SUPERSEDED' ? 'closed' : p.draft ? 'draft' : 'open'
    const participants = p.participants ?? []
    return {
      provider: 'bitbucket',
      repo,
      number: p.id,
      title: p.title,
      body: p.description ?? p.summary?.raw ?? '',
      state,
      author: user(p.author),
      head: p.source?.branch?.name,
      base: p.destination?.branch?.name,
      headSha: p.source?.commit?.hash,
      url: p.links?.html?.href,
      createdAt: p.created_on,
      updatedAt: p.updated_on,
      mergedAt: state === 'merged' ? p.updated_on : null,
      closedAt: state === 'closed' ? p.updated_on : null,
      draft: !!p.draft,
      comments: p.comment_count ?? 0,
      reviewers: (p.reviewers ?? []).map(user),
      approvals: participants.filter((x: any) => x.approved).length,
    }
  }

  async me() {
    return user(await this.req('/user'))
  }
  async listRepos() {
    const list = await this.paged('/repositories?role=member&sort=-updated_on', 500)
    return list.map((r) => this.repo(r))
  }
  async searchRepos(term: string) {
    const t = term.trim().replace(/"/g, '')
    if (!t) return []
    const list = await this.paged(`/repositories?role=member&sort=-updated_on&q=${encodeURIComponent(`name ~ "${t}"`)}`, 100)
    return list.map((r) => this.repo(r))
  }
  async listOwners() {
    const list = await this.paged<any>('/user/permissions/workspaces')
    return list.map((w) => w.workspace.slug)
  }
  async createRepo(i: { owner?: string; name: string; description?: string; private: boolean }) {
    const ws = i.owner || (await this.listOwners())[0]
    const slug = i.name.toLowerCase().replace(/[^a-z0-9._-]+/g, '-')
    const r = await this.req(`/repositories/${ws}/${slug}`, {
      method: 'POST',
      body: JSON.stringify({ scm: 'git', is_private: i.private, description: i.description ?? '' }),
    })
    return this.repo(r)
  }
  async listPRs(repo: string, state: 'open' | 'closed' | 'all' = 'open') {
    const q = state === 'open' ? 'state=OPEN' : state === 'closed' ? 'state=MERGED&state=DECLINED' : 'state=OPEN&state=MERGED&state=DECLINED'
    const list = await this.paged(`/repositories/${repo}/pullrequests?${q}`, 200)
    return list.map((p) => this.pr(repo, p))
  }
  async getPR(repo: string, n: number) {
    const p = this.pr(repo, await this.req(`/repositories/${repo}/pullrequests/${n}`))
    const stat = await this.paged<any>(`/repositories/${repo}/pullrequests/${n}/diffstat`, 1000).catch(() => [])
    p.additions = stat.reduce((s, f) => s + (f.lines_added ?? 0), 0)
    p.deletions = stat.reduce((s, f) => s + (f.lines_removed ?? 0), 0)
    p.changedFiles = stat.length
    return p
  }
  async prFiles(repo: string, n: number): Promise<PRFile[]> {
    const [stat, diff] = await Promise.all([
      this.paged<any>(`/repositories/${repo}/pullrequests/${n}/diffstat`, 1000),
      this.req<string>(`/repositories/${repo}/pullrequests/${n}/diff`, { text: true }).catch(() => ''),
    ])
    const patches = splitUnifiedDiff(diff)
    return stat.map((f) => {
      const path = f.new?.path ?? f.old?.path
      return {
        path,
        oldPath: f.old?.path !== f.new?.path ? f.old?.path : undefined,
        status: f.status,
        additions: f.lines_added ?? 0,
        deletions: f.lines_removed ?? 0,
        patch: patches.get(path),
      }
    })
  }
  async prCommits(repo: string, n: number) {
    const list = await this.paged<any>(`/repositories/${repo}/pullrequests/${n}/commits`)
    return list.map((c) => ({ sha: c.hash, message: c.message, author: c.author?.user?.display_name ?? c.author?.raw, date: c.date }))
  }
  async prReviews(repo: string, n: number): Promise<PRReview[]> {
    const p = await this.req(`/repositories/${repo}/pullrequests/${n}`)
    return (p.participants ?? [])
      .filter((x: any) => x.approved || x.state)
      .map((x: any) => ({
        author: user(x.user),
        state: x.approved ? 'APPROVED' : x.state === 'changes_requested' ? 'CHANGES_REQUESTED' : 'COMMENTED',
        body: '',
        submittedAt: x.participated_on,
      }))
  }
  async prComments(repo: string, n: number): Promise<PRComment[]> {
    const list = await this.paged<any>(`/repositories/${repo}/pullrequests/${n}/comments`)
    return list
      .filter((c) => !c.deleted)
      .map((c) => ({ id: c.id, author: user(c.user), body: c.content?.raw ?? '', createdAt: c.created_on, path: c.inline?.path, line: c.inline?.to ?? c.inline?.from }))
  }
  async prTimeline(repo: string, n: number): Promise<TimelineEvent[]> {
    const list = await this.paged<any>(`/repositories/${repo}/pullrequests/${n}/activity`, 300)
    const out: TimelineEvent[] = []
    for (const a of list) {
      if (a.approval) out.push({ type: 'reviewed', actor: user(a.approval.user), at: a.approval.date, approved: true, text: t('approved') })
      else if (a.changes_requested) out.push({ type: 'reviewed', actor: user(a.changes_requested.user), at: a.changes_requested.date, text: t('requested changes') })
      else if (a.comment) out.push({ type: 'commented', actor: user(a.comment.user), at: a.comment.created_on, text: (a.comment.content?.raw ?? '').slice(0, 140) })
      else if (a.update) {
        const s = a.update.state
        out.push({
          type: s === 'MERGED' ? 'merged' : s === 'DECLINED' ? 'closed' : 'updated',
          actor: user(a.update.author),
          at: a.update.date,
          text: s === 'MERGED' ? t('merged') : s === 'DECLINED' ? t('declined the PR') : t('updated the PR'),
        })
      }
    }
    return out.reverse()
  }
  async createPR(repo: string, i: CreatePRInput) {
    const reviewers = i.reviewers?.length ? i.reviewers.map((r) => (r.startsWith('{') ? { uuid: r } : { username: r })) : []
    const p = await this.req(`/repositories/${repo}/pullrequests`, {
      method: 'POST',
      body: JSON.stringify({
        title: i.title,
        description: i.body,
        source: { branch: { name: i.head } },
        destination: { branch: { name: i.base } },
        draft: !!i.draft,
        reviewers,
        close_source_branch: true,
      }),
    })
    return this.pr(repo, p)
  }
  async mergePR(repo: string, n: number, method: 'merge' | 'squash' | 'rebase', message?: string) {
    const strategy = method === 'merge' ? 'merge_commit' : method === 'squash' ? 'squash' : 'fast_forward'
    await this.req(`/repositories/${repo}/pullrequests/${n}/merge`, { method: 'POST', body: JSON.stringify({ merge_strategy: strategy, message }) })
  }
  async reviewPR(repo: string, n: number, event: 'APPROVE' | 'REQUEST_CHANGES' | 'COMMENT', body: string) {
    if (body) await this.commentPR(repo, n, body)
    if (event === 'APPROVE') await this.req(`/repositories/${repo}/pullrequests/${n}/approve`, { method: 'POST' })
    if (event === 'REQUEST_CHANGES') await this.req(`/repositories/${repo}/pullrequests/${n}/request-changes`, { method: 'POST' })
  }
  async commentPR(repo: string, n: number, body: string) {
    await this.req(`/repositories/${repo}/pullrequests/${n}/comments`, { method: 'POST', body: JSON.stringify({ content: { raw: body } }) })
  }
  async closePR(repo: string, n: number) {
    await this.req(`/repositories/${repo}/pullrequests/${n}/decline`, { method: 'POST' })
  }
  async checks(repo: string, sha: string): Promise<Check[]> {
    const list = await this.paged<any>(`/repositories/${repo}/commit/${sha}/statuses`).catch(() => [])
    return list.map((s) => ({
      name: s.name || s.key,
      status: s.state === 'INPROGRESS' ? 'in_progress' : 'completed',
      conclusion: s.state === 'SUCCESSFUL' ? 'success' : s.state === 'FAILED' ? 'failure' : s.state === 'STOPPED' ? 'cancelled' : null,
      url: s.url,
    }))
  }
  private issue(repo: string, i: any): Issue {
    return {
      provider: 'bitbucket',
      repo,
      number: i.id,
      title: i.title,
      body: i.content?.raw ?? '',
      state: ['new', 'open', 'on hold'].includes(i.state) ? 'open' : 'closed',
      author: user(i.reporter),
      assignees: i.assignee ? [user(i.assignee)] : [],
      labels: [i.kind, i.priority].filter(Boolean),
      url: i.links?.html?.href,
      createdAt: i.created_on,
      updatedAt: i.updated_on,
      comments: 0,
    }
  }
  async listIssues(repo: string, state: 'open' | 'closed' | 'all' = 'open') {
    const q = state === 'open' ? '?q=' + encodeURIComponent('state="new" OR state="open"') : state === 'closed' ? '?q=' + encodeURIComponent('state="resolved" OR state="closed"') : ''
    const list = await this.paged<any>(`/repositories/${repo}/issues${q}`, 200)
    return list.map((i) => this.issue(repo, i))
  }
  async createIssue(repo: string, i: { title: string; body: string }) {
    return this.issue(repo, await this.req(`/repositories/${repo}/issues`, { method: 'POST', body: JSON.stringify({ title: i.title, content: { raw: i.body } }) }))
  }
  async issueComments(repo: string, n: number) {
    const list = await this.paged<any>(`/repositories/${repo}/issues/${n}/comments`)
    return list.filter((c) => c.content?.raw).map((c) => ({ id: c.id, author: user(c.user), body: c.content.raw, createdAt: c.created_on }))
  }
  async commentIssue(repo: string, n: number, body: string) {
    await this.req(`/repositories/${repo}/issues/${n}/comments`, { method: 'POST', body: JSON.stringify({ content: { raw: body } }) })
  }
  async setIssueState(repo: string, n: number, state: 'open' | 'closed') {
    await this.req(`/repositories/${repo}/issues/${n}`, { method: 'PUT', body: JSON.stringify({ state: state === 'open' ? 'open' : 'resolved' }) })
  }
  async releases(repo: string): Promise<Release[]> {
    // Bitbucket no tiene releases: se muestran los tags
    const list = await this.paged<any>(`/repositories/${repo}/refs/tags?sort=-target.date`, 100)
    return list.map((t) => ({ name: t.name, tag: t.name, body: t.message ?? '', draft: false, prerelease: false, url: t.links?.html?.href, createdAt: t.date ?? t.target?.date }))
  }
  async createRelease(repo: string, i: { tag: string; name: string; body: string; target?: string }) {
    const t = await this.req(`/repositories/${repo}/refs/tags`, { method: 'POST', body: JSON.stringify({ name: i.tag, target: { hash: i.target }, message: i.body }) })
    return { name: t.name, tag: t.name, body: i.body, draft: false, prerelease: false, url: t.links?.html?.href, createdAt: new Date().toISOString() }
  }
  async collaborators(repo: string) {
    const ws = repo.split('/')[0]
    const list = await this.paged<any>(`/workspaces/${ws}/members`).catch(() => [])
    return list.map((m) => user(m.user))
  }
}

/** Separa un diff unificado de varios archivos en un mapa ruta → parche (solo hunks). */
export function splitUnifiedDiff(diff: string): Map<string, string> {
  const map = new Map<string, string>()
  const chunks = diff.split(/^diff --git /m).slice(1)
  for (const chunk of chunks) {
    const plus = chunk.match(/^\+\+\+ (?:b\/)?(.+)$/m)?.[1]
    const minus = chunk.match(/^--- (?:a\/)?(.+)$/m)?.[1]
    const path = plus && plus !== '/dev/null' ? plus : minus
    if (!path) continue
    const at = chunk.indexOf('\n@@')
    map.set(path.trim(), at >= 0 ? chunk.slice(at + 1) : '')
  }
  return map
}
