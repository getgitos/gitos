export type ProviderId = 'github' | 'bitbucket'

export interface Account {
  provider: ProviderId
  login: string
  name?: string
  avatarUrl?: string
  email?: string // Bitbucket: email de Atlassian para API tokens
  tokenType?: 'api_token' | 'app_password' | 'pat' | 'oauth'
}

export interface HostUser {
  login: string
  name?: string
  avatarUrl?: string
}

export interface HostRepo {
  provider: ProviderId
  fullName: string // owner/name
  name: string
  owner: string
  description?: string
  private: boolean
  defaultBranch: string
  cloneUrl: string
  sshUrl?: string
  htmlUrl: string
  updatedAt?: string
}

export type PRState = 'open' | 'closed' | 'merged' | 'draft'

export interface PullRequest {
  provider: ProviderId
  repo: string
  number: number
  title: string
  body: string
  state: PRState
  author: HostUser
  head: string
  base: string
  headSha?: string
  url: string
  createdAt: string
  updatedAt: string
  mergedAt?: string | null
  closedAt?: string | null
  draft?: boolean
  comments?: number
  reviewers?: HostUser[]
  approvals?: number
  additions?: number
  deletions?: number
  changedFiles?: number
  mergeable?: boolean | null
  labels?: string[]
}

export interface PRFile {
  path: string
  oldPath?: string
  status: string
  additions: number
  deletions: number
  patch?: string
}

export interface PRReview {
  author: HostUser
  state: 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED' | 'DISMISSED' | 'PENDING'
  body: string
  submittedAt: string
}

export interface PRComment {
  id: string | number
  author: HostUser
  body: string
  createdAt: string
  path?: string
  line?: number
}

export interface Check {
  name: string
  status: 'queued' | 'in_progress' | 'completed'
  conclusion?: string | null // success | failure | neutral | cancelled | skipped
  url?: string
}

export interface TimelineEvent {
  type: string // committed | reviewed | commented | merged | closed | reopened | labeled | review_requested | opened
  actor?: HostUser
  at: string
  text: string
  /** Revisión aprobatoria (para colorear sin depender del texto traducido). */
  approved?: boolean
}

export interface Issue {
  provider: ProviderId
  repo: string
  number: number
  title: string
  body: string
  state: 'open' | 'closed'
  author: HostUser
  assignees: HostUser[]
  labels: string[]
  url: string
  createdAt: string
  updatedAt: string
  comments: number
}

export interface Release {
  name: string
  tag: string
  body: string
  draft: boolean
  prerelease: boolean
  url: string
  createdAt: string
}

export interface CreatePRInput {
  title: string
  body: string
  head: string
  base: string
  draft?: boolean
  reviewers?: string[]
}

export interface HostingProvider {
  id: ProviderId
  label: string
  /** credenciales para git por HTTPS */
  gitAuth(): { username: string; password: string }
  /** Renueva el token si está por vencer (OAuth de Bitbucket). */
  ensureFresh?(): Promise<void>
  me(): Promise<HostUser>
  listRepos(): Promise<HostRepo[]>
  /** busca en el servidor (más allá de lo cargado por listRepos): primero en tus cuentas, luego públicos */
  searchRepos(term: string): Promise<HostRepo[]>
  listOwners(): Promise<string[]> // usuario + organizaciones / workspaces
  createRepo(input: { owner?: string; name: string; description?: string; private: boolean }): Promise<HostRepo>
  listPRs(repo: string, state?: 'open' | 'closed' | 'all'): Promise<PullRequest[]>
  getPR(repo: string, n: number): Promise<PullRequest>
  prFiles(repo: string, n: number): Promise<PRFile[]>
  prCommits(repo: string, n: number): Promise<{ sha: string; message: string; author: string; date: string }[]>
  prReviews(repo: string, n: number): Promise<PRReview[]>
  prComments(repo: string, n: number): Promise<PRComment[]>
  prTimeline(repo: string, n: number): Promise<TimelineEvent[]>
  createPR(repo: string, input: CreatePRInput): Promise<PullRequest>
  mergePR(repo: string, n: number, method: 'merge' | 'squash' | 'rebase', message?: string): Promise<void>
  reviewPR(repo: string, n: number, event: 'APPROVE' | 'REQUEST_CHANGES' | 'COMMENT', body: string): Promise<void>
  commentPR(repo: string, n: number, body: string): Promise<void>
  closePR(repo: string, n: number): Promise<void>
  checks(repo: string, sha: string): Promise<Check[]>
  listIssues(repo: string, state?: 'open' | 'closed' | 'all'): Promise<Issue[]>
  createIssue(repo: string, input: { title: string; body: string; labels?: string[] }): Promise<Issue>
  issueComments(repo: string, n: number): Promise<PRComment[]>
  commentIssue(repo: string, n: number, body: string): Promise<void>
  setIssueState(repo: string, n: number, state: 'open' | 'closed'): Promise<void>
  releases(repo: string): Promise<Release[]>
  createRelease(repo: string, input: { tag: string; name: string; body: string; target?: string; draft?: boolean }): Promise<Release>
  collaborators(repo: string): Promise<HostUser[]>
}
