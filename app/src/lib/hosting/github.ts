import { t } from '../i18n'
import type {
  Check, CreatePRInput, HostRepo, HostUser, HostingProvider, Issue, PRComment, PRFile, PRReview, PullRequest, Release, TimelineEvent,
} from './types'

const API = 'https://api.github.com'

const user = (u: any): HostUser => ({ login: u?.login ?? 'ghost', name: u?.name, avatarUrl: u?.avatar_url })

export class GitHubProvider implements HostingProvider {
  id = 'github' as const
  label = 'GitHub'
  constructor(private token: string) {}

  gitAuth() {
    return { username: 'x-access-token', password: this.token }
  }

  private async req<T = any>(path: string, init: RequestInit & { raw?: boolean } = {}): Promise<T> {
    const res = await fetch(path.startsWith('http') ? path : API + path, {
      ...init,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${this.token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init.headers || {}),
      },
    })
    if (!res.ok) {
      const j = await res.json().catch(() => ({}))
      const detail = j.errors?.map((e: any) => (typeof e === 'string' ? e : e.message || e.code)).filter(Boolean).join('; ')
      throw new Error(`GitHub ${res.status}: ${j.message || res.statusText}${detail ? ' — ' + detail : ''}`)
    }
    if (res.status === 204) return undefined as T
    return res.json()
  }

  private async paged<T = any>(path: string, max = 300): Promise<T[]> {
    const out: T[] = []
    for (let page = 1; out.length < max; page++) {
      const sep = path.includes('?') ? '&' : '?'
      const batch = await this.req<T[]>(`${path}${sep}per_page=100&page=${page}`)
      out.push(...batch)
      if (batch.length < 100) break
    }
    return out
  }

  private repo(r: any): HostRepo {
    return {
      provider: 'github',
      fullName: r.full_name,
      name: r.name,
      owner: r.owner.login,
      description: r.description ?? undefined,
      private: r.private,
      defaultBranch: r.default_branch ?? 'main',
      cloneUrl: r.clone_url,
      sshUrl: r.ssh_url,
      htmlUrl: r.html_url,
      updatedAt: r.pushed_at ?? r.updated_at,
    }
  }

  private pr(repo: string, p: any): PullRequest {
    return {
      provider: 'github',
      repo,
      number: p.number,
      title: p.title,
      body: p.body ?? '',
      state: p.merged_at ? 'merged' : p.state === 'closed' ? 'closed' : p.draft ? 'draft' : 'open',
      author: user(p.user),
      head: p.head?.ref,
      base: p.base?.ref,
      headSha: p.head?.sha,
      url: p.html_url,
      createdAt: p.created_at,
      updatedAt: p.updated_at,
      mergedAt: p.merged_at,
      closedAt: p.closed_at,
      draft: p.draft,
      comments: (p.comments ?? 0) + (p.review_comments ?? 0),
      reviewers: (p.requested_reviewers ?? []).map(user),
      additions: p.additions,
      deletions: p.deletions,
      changedFiles: p.changed_files,
      mergeable: p.mergeable,
      labels: (p.labels ?? []).map((l: any) => l.name),
    }
  }

  async me() {
    return user(await this.req('/user'))
  }
  async listRepos() {
    const list = await this.paged('/user/repos?sort=pushed&affiliation=owner,collaborator,organization_member', 500)
    return list.map((r) => this.repo(r))
  }
  async searchRepos(term: string) {
    const t = term.trim()
    if (!t) return []
    const owners = await this.listOwners().catch(() => [] as string[])
    const [me, ...orgs] = owners
    const scope = [me ? `user:${me}` : '', ...orgs.map((o) => `org:${o}`)].filter(Boolean).join(' ')
    const search = (q: string, n: number) =>
      this.req<{ items: any[] }>(`/search/repositories?q=${encodeURIComponent(q)}&sort=updated&per_page=${n}`).then((r) => r.items.map((x) => this.repo(x)))
    const [mine, everyone] = await Promise.all([scope ? search(`${t} in:name,description fork:true ${scope}`, 50) : Promise.resolve([]), search(`${t} in:name`, 20).catch(() => [])])
    const seen = new Set(mine.map((r) => r.fullName))
    return [...mine, ...everyone.filter((r) => !seen.has(r.fullName))]
  }
  async listOwners() {
    const me = await this.me()
    const orgs = await this.paged<any>('/user/orgs')
    return [me.login, ...orgs.map((o) => o.login)]
  }
  async createRepo(i: { owner?: string; name: string; description?: string; private: boolean }) {
    const me = await this.me()
    const path = i.owner && i.owner !== me.login ? `/orgs/${i.owner}/repos` : '/user/repos'
    const r = await this.req(path, { method: 'POST', body: JSON.stringify({ name: i.name, description: i.description, private: i.private, auto_init: false }) })
    return this.repo(r)
  }
  async listPRs(repo: string, state: 'open' | 'closed' | 'all' = 'open') {
    const list = await this.paged(`/repos/${repo}/pulls?state=${state}&sort=updated&direction=desc`, 200)
    return list.map((p) => this.pr(repo, p))
  }
  async getPR(repo: string, n: number) {
    const p = this.pr(repo, await this.req(`/repos/${repo}/pulls/${n}`))
    const reviews = await this.prReviews(repo, n).catch(() => [])
    p.approvals = latestByAuthor(reviews).filter((r) => r.state === 'APPROVED').length
    return p
  }
  async prFiles(repo: string, n: number): Promise<PRFile[]> {
    const files = await this.paged<any>(`/repos/${repo}/pulls/${n}/files`, 1000)
    return files.map((f) => ({ path: f.filename, oldPath: f.previous_filename, status: f.status, additions: f.additions, deletions: f.deletions, patch: f.patch }))
  }
  async prCommits(repo: string, n: number) {
    const list = await this.paged<any>(`/repos/${repo}/pulls/${n}/commits`)
    return list.map((c) => ({ sha: c.sha, message: c.commit.message, author: c.author?.login ?? c.commit.author.name, date: c.commit.author.date }))
  }
  async prReviews(repo: string, n: number): Promise<PRReview[]> {
    const list = await this.paged<any>(`/repos/${repo}/pulls/${n}/reviews`)
    return list.map((r) => ({ author: user(r.user), state: r.state, body: r.body ?? '', submittedAt: r.submitted_at }))
  }
  async prComments(repo: string, n: number): Promise<PRComment[]> {
    const [issue, review] = await Promise.all([
      this.paged<any>(`/repos/${repo}/issues/${n}/comments`),
      this.paged<any>(`/repos/${repo}/pulls/${n}/comments`),
    ])
    return [
      ...issue.map((c) => ({ id: c.id, author: user(c.user), body: c.body, createdAt: c.created_at })),
      ...review.map((c) => ({ id: c.id, author: user(c.user), body: c.body, createdAt: c.created_at, path: c.path, line: c.line ?? c.original_line })),
    ].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  }
  async prTimeline(repo: string, n: number): Promise<TimelineEvent[]> {
    const list = await this.paged<any>(`/repos/${repo}/issues/${n}/timeline`)
    const out: TimelineEvent[] = []
    for (const e of list) {
      const at = e.created_at || e.submitted_at || e.author?.date || e.committer?.date
      if (!at) continue
      const actor = e.actor || e.user ? user(e.actor || e.user) : e.author?.name ? { login: e.author.name } : undefined
      switch (e.event) {
        case 'committed': out.push({ type: 'committed', actor, at, text: e.message?.split('\n')[0] ?? 'commit' }); break
        case 'reviewed': out.push({ type: 'reviewed', actor, at, approved: e.state === 'approved', text: e.state === 'approved' ? t('approved') : e.state === 'changes_requested' ? t('requested changes') : t('reviewed') }); break
        case 'commented': out.push({ type: 'commented', actor, at, text: e.body?.slice(0, 140) ?? '' }); break
        case 'merged': out.push({ type: 'merged', actor, at, text: t('merged') }); break
        case 'closed': out.push({ type: 'closed', actor, at, text: t('closed the PR') }); break
        case 'reopened': out.push({ type: 'reopened', actor, at, text: t('reopened the PR') }); break
        case 'labeled': out.push({ type: 'labeled', actor, at, text: t('added label «{label}»', { label: e.label?.name }) }); break
        case 'review_requested': out.push({ type: 'review_requested', actor, at, text: t('requested review from {who}', { who: e.requested_reviewer?.login ?? e.requested_team?.name ?? '' }) }); break
        case 'ready_for_review': out.push({ type: 'ready', actor, at, text: t('marked it ready for review') }); break
        case 'head_ref_force_pushed': out.push({ type: 'force_pushed', actor, at, text: t('force-pushed') }); break
      }
    }
    return out
  }
  async createPR(repo: string, i: CreatePRInput) {
    const p = await this.req(`/repos/${repo}/pulls`, { method: 'POST', body: JSON.stringify({ title: i.title, body: i.body, head: i.head, base: i.base, draft: !!i.draft }) })
    if (i.reviewers?.length) {
      await this.req(`/repos/${repo}/pulls/${p.number}/requested_reviewers`, { method: 'POST', body: JSON.stringify({ reviewers: i.reviewers }) }).catch(() => undefined)
    }
    return this.pr(repo, p)
  }
  async mergePR(repo: string, n: number, method: 'merge' | 'squash' | 'rebase', message?: string) {
    await this.req(`/repos/${repo}/pulls/${n}/merge`, { method: 'PUT', body: JSON.stringify({ merge_method: method, commit_title: message }) })
  }
  async reviewPR(repo: string, n: number, event: 'APPROVE' | 'REQUEST_CHANGES' | 'COMMENT', body: string) {
    await this.req(`/repos/${repo}/pulls/${n}/reviews`, { method: 'POST', body: JSON.stringify({ event, body }) })
  }
  async commentPR(repo: string, n: number, body: string) {
    await this.req(`/repos/${repo}/issues/${n}/comments`, { method: 'POST', body: JSON.stringify({ body }) })
  }
  async closePR(repo: string, n: number) {
    await this.req(`/repos/${repo}/pulls/${n}`, { method: 'PATCH', body: JSON.stringify({ state: 'closed' }) })
  }
  async checks(repo: string, sha: string): Promise<Check[]> {
    const [runs, statuses] = await Promise.all([
      this.req<any>(`/repos/${repo}/commits/${sha}/check-runs?per_page=100`).catch(() => ({ check_runs: [] })),
      this.req<any>(`/repos/${repo}/commits/${sha}/status`).catch(() => ({ statuses: [] })),
    ])
    return [
      ...runs.check_runs.map((c: any) => ({ name: c.name, status: c.status, conclusion: c.conclusion, url: c.html_url })),
      ...statuses.statuses.map((s: any) => ({
        name: s.context,
        status: s.state === 'pending' ? 'in_progress' : 'completed',
        conclusion: s.state === 'pending' ? null : s.state === 'error' ? 'failure' : s.state,
        url: s.target_url,
      })),
    ]
  }
  private issue(repo: string, i: any): Issue {
    return {
      provider: 'github',
      repo,
      number: i.number,
      title: i.title,
      body: i.body ?? '',
      state: i.state,
      author: user(i.user),
      assignees: (i.assignees ?? []).map(user),
      labels: (i.labels ?? []).map((l: any) => (typeof l === 'string' ? l : l.name)),
      url: i.html_url,
      createdAt: i.created_at,
      updatedAt: i.updated_at,
      comments: i.comments ?? 0,
    }
  }
  async listIssues(repo: string, state: 'open' | 'closed' | 'all' = 'open') {
    const list = await this.paged<any>(`/repos/${repo}/issues?state=${state}&sort=updated`, 200)
    return list.filter((i) => !i.pull_request).map((i) => this.issue(repo, i))
  }
  async createIssue(repo: string, i: { title: string; body: string; labels?: string[] }) {
    return this.issue(repo, await this.req(`/repos/${repo}/issues`, { method: 'POST', body: JSON.stringify(i) }))
  }
  async issueComments(repo: string, n: number) {
    const list = await this.paged<any>(`/repos/${repo}/issues/${n}/comments`)
    return list.map((c) => ({ id: c.id, author: user(c.user), body: c.body, createdAt: c.created_at }))
  }
  async commentIssue(repo: string, n: number, body: string) {
    await this.commentPR(repo, n, body)
  }
  async setIssueState(repo: string, n: number, state: 'open' | 'closed') {
    await this.req(`/repos/${repo}/issues/${n}`, { method: 'PATCH', body: JSON.stringify({ state }) })
  }
  async releases(repo: string): Promise<Release[]> {
    const list = await this.paged<any>(`/repos/${repo}/releases`, 100)
    return list.map((r) => ({ name: r.name || r.tag_name, tag: r.tag_name, body: r.body ?? '', draft: r.draft, prerelease: r.prerelease, url: r.html_url, createdAt: r.created_at }))
  }
  async createRelease(repo: string, i: { tag: string; name: string; body: string; target?: string; draft?: boolean }) {
    const r = await this.req(`/repos/${repo}/releases`, {
      method: 'POST',
      body: JSON.stringify({ tag_name: i.tag, name: i.name, body: i.body, target_commitish: i.target, draft: !!i.draft }),
    })
    return { name: r.name, tag: r.tag_name, body: r.body ?? '', draft: r.draft, prerelease: r.prerelease, url: r.html_url, createdAt: r.created_at }
  }
  async collaborators(repo: string) {
    const list = await this.paged<any>(`/repos/${repo}/collaborators`).catch(() => [])
    return list.map(user)
  }
}

export function latestByAuthor(reviews: PRReview[]) {
  const map = new Map<string, PRReview>()
  for (const r of reviews) if (r.state !== 'COMMENTED') map.set(r.author.login, r)
  return [...map.values()]
}
