// Cliente del backend Rails de Gitos (usuarios, organizaciones, permisos, tableros y tarjetas).
import { t, lang } from './i18n'
import { load, save } from './prefs'
import { getSecret, setSecret } from './secrets'

export interface User { id: number; name: string; email: string; avatar_url?: string | null; github_login?: string | null; bitbucket_login?: string | null }
export interface Organization { id: number; name: string; slug?: string; role?: string; created_at?: string }
export interface Membership { id: number; role: string; user: User; created_at?: string }
export interface Invitation { id: number; email: string; role: string; token: string }
export interface Project { id: number; organization_id: number; name: string; key: string; description?: string | null; color?: string | null }
export interface ProjectRepository { id: number; provider: string; full_name: string; clone_url?: string; default_branch?: string; html_url?: string }
export type GitState = 'todo' | 'in_progress' | 'in_review' | 'ready' | 'merged' | 'deployed' | 'none'
export interface Column { id: number; name: string; position: number; git_state: GitState; wip_limit?: number | null; cards?: Card[] }
export interface CardLink { id: number; kind: 'branch' | 'pull_request' | 'commit' | 'issue' | 'deployment'; provider?: string; repository?: string; ref?: string; number?: number; url?: string; state?: string; title?: string }
export interface Card {
  id: number
  key: string
  project_id: number
  title: string
  description?: string | null
  kind: 'feature' | 'bug' | 'chore' | 'spike' | 'epic'
  priority: 'low' | 'medium' | 'high' | 'urgent'
  column_id: number
  position: number
  assignee?: User | null
  assignee_id?: number | null
  reporter?: User | null
  labels: string[]
  estimate?: number | null
  start_on?: string | null
  due_on?: string | null
  sprint_id?: number | null
  parent_id?: number | null
  subtasks?: Card[]
  links?: CardLink[]
  links_count?: number
  links_summary?: { branches: number; pull_requests: number; open_pull_requests: number; merged_pull_requests: number; deployments: number }
  comments_count?: number
  parent?: Pick<Card, 'id' | 'key' | 'title'> | null
  created_at?: string
  updated_at?: string
}
export interface Comment { id: number; body: string; author: User | null; created_at: string; edited_at?: string | null }
export interface Sprint { id: number; name: string; goal?: string | null; starts_on?: string | null; ends_on?: string | null; state: 'planned' | 'active' | 'closed' }
export interface Rule { id: number; name?: string; trigger: string; column_id: number; enabled: boolean }
export interface Activity { id: number; action: string; actor?: User | null; subject_type?: string; subject_id?: number; data?: Record<string, any>; created_at: string }
export interface Notification { id: number; kind: 'assigned' | 'mentioned' | string; read_at?: string | null; read?: boolean; created_at: string; data?: { key?: string; title?: string; excerpt?: string }; actor?: User | null; card?: Pick<Card, 'id' | 'key' | 'title' | 'project_id'> | null }

// Repo guardado en la cuenta para verlo en todos los dispositivos: solo URL y metadatos.
export interface OauthTokens {
  access_token: string
  refresh_token?: string
  expires_in?: number
  scope?: string
}
export type OauthHandoff =
  | { status: 'pending'; provider: string }
  | { status: 'error'; provider: string; error: string }
  | ({ status: 'ready'; provider: string } & OauthTokens)

export interface SavedRepository { id: number; clone_url: string; name: string; provider?: string | null; full_name?: string | null; html_url?: string | null; default_branch?: string | null; updated_at?: string }

export class ApiError extends Error {
  constructor(message: string, public status: number, public code?: string) {
    super(message)
  }
}

let token: string | null = null
// Desarrollo (vite dev) → backend local; apps empaquetadas (Electron, iOS, Android) → producción.
const DEFAULT_API = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:3090' : 'https://api.getgitos.com')
let baseUrl: string = load('apiUrl', DEFAULT_API)
// El dominio de producción cambió a getgitos.com; las apps que guardaron el viejo se mudan solas.
if (baseUrl === 'https://gitos-api.aircaves.com') {
  baseUrl = 'https://api.getgitos.com'
  save('apiUrl', baseUrl)
}

export const getApiUrl = () => baseUrl
export function setApiUrl(url: string) {
  baseUrl = url.replace(/\/$/, '')
  save('apiUrl', baseUrl)
}
export const PROD_API = 'https://api.getgitos.com'
export const LOCAL_API = 'http://localhost:3090'
// Una sesión por servidor: cambiar de servidor no reutiliza un token de otro.
const tokenKey = () => {
  try {
    return 'api.token@' + new URL(baseUrl).host
  } catch {
    return 'api.token@' + baseUrl
  }
}
export async function loadToken() {
  token = await getSecret(tokenKey())
  if (!token && /localhost:3090$/.test(tokenKey())) token = await getSecret('api.token') // sesiones antiguas del backend local
  // Mismo servidor con dominio nuevo: la sesión de gitos-api.aircaves.com sigue valiendo.
  if (!token && tokenKey() === 'api.token@api.getgitos.com') {
    token = await getSecret(LEGACY_KEY)
    if (token) {
      await setSecret(tokenKey(), token)
      await setSecret(LEGACY_KEY, null)
    }
  }
  return token
}
const LEGACY_KEY = 'api.token@gitos-api.aircaves.com'
export async function setToken(t: string | null) {
  token = t
  await setSecret(tokenKey(), t)
  // Al cerrar sesión no debe quedar ninguna sesión vieja que loadToken pueda revivir.
  if (t === null && tokenKey() === 'api.token@api.getgitos.com') await setSecret(LEGACY_KEY, null)
}
export const hasToken = () => !!token

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${baseUrl}/api/v1${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  }).catch(() => {
    throw new ApiError(t('Could not connect to the Gitos server ({url})', { url: baseUrl }), 0)
  })
  if (res.status === 204) return undefined as T
  const json = await res.json().catch(() => ({}))
  if (!res.ok) {
    const e = json.error ?? {}
    const details = e.details ? Object.entries(e.details).map(([k, v]) => `${k} ${Array.isArray(v) ? v.join(', ') : v}`).join('; ') : ''
    throw new ApiError((e.message || res.statusText) + (details ? ` (${details})` : ''), res.status, e.code)
  }
  return json as T
}

const unwrap = <T>(v: any, key: string): T => (v && typeof v === 'object' && key in v ? v[key] : v)
const q = (params: Record<string, unknown>) => {
  const s = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&')
  return s ? `?${s}` : ''
}

export const api = {
  health: () => request<{ status: string; database?: string }>('GET', '/health'),
  signup: (i: { name: string; email: string; password: string }) => request<{ token: string; user: User }>('POST', '/auth/signup', i),
  login: (i: { email: string; password: string }) => request<{ token: string; user: User }>('POST', '/auth/login', i),
  logout: () => request<void>('DELETE', '/auth/logout'),
  deleteMe: () => request<void>('DELETE', '/me'),
  me: async () => unwrap<User>(await request('GET', '/me'), 'user'),
  updateMe: async (i: Partial<User>) => unwrap<User>(await request('PATCH', '/me', i), 'user'),

  organizations: async () => unwrap<Organization[]>(await request('GET', '/organizations'), 'organizations'),
  createOrganization: async (name: string) => unwrap<Organization>(await request('POST', '/organizations', { name }), 'organization'),
  updateOrganization: async (id: number, name: string) => unwrap<Organization>(await request('PATCH', `/organizations/${id}`, { name }), 'organization'),
  permissions: (orgId: number) => request<{ role: string; permissions: string[] }>('GET', `/organizations/${orgId}/permissions`),
  memberships: async (orgId: number) => unwrap<Membership[]>(await request('GET', `/organizations/${orgId}/memberships`), 'memberships'),
  invite: (orgId: number, email: string, role: string) => request<{ type: 'membership' | 'invitation'; membership?: Membership; invitation?: Invitation }>('POST', `/organizations/${orgId}/memberships`, { email, role }),
  invitations: (orgId: number) => request<Invitation[]>('GET', `/organizations/${orgId}/invitations`),
  revokeInvitation: (id: number) => request<void>('DELETE', `/invitations/${id}`),
  updateMembership: (orgId: number, id: number, role: string) => request<any>('PATCH', `/organizations/${orgId}/memberships/${id}`, { role }),
  removeMembership: (orgId: number, id: number) => request<void>('DELETE', `/organizations/${orgId}/memberships/${id}`),
  acceptInvitation: (t: string) => request<any>('POST', `/invitations/${t}/accept`),
  auditLogs: async (orgId: number) => unwrap<Activity[]>(await request('GET', `/organizations/${orgId}/audit_logs?per_page=100`), 'audit_logs'),

  projects: async (orgId: number) => unwrap<Project[]>(await request('GET', `/organizations/${orgId}/projects`), 'projects'),
  createProject: async (orgId: number, i: Partial<Project>) => unwrap<Project>(await request('POST', `/organizations/${orgId}/projects`, { ...i, locale: lang }), 'project'),
  updateProject: async (id: number, i: Partial<Project>) => unwrap<Project>(await request('PATCH', `/projects/${id}`, i), 'project'),
  repositories: async (pid: number) => unwrap<ProjectRepository[]>(await request('GET', `/projects/${pid}/repositories`), 'repositories'),
  addRepository: async (pid: number, i: Partial<ProjectRepository>) => unwrap<ProjectRepository>(await request('POST', `/projects/${pid}/repositories`, i), 'repository'),
  removeRepository: (id: number) => request<void>('DELETE', `/repositories/${id}`),
  oauthStart: (provider: 'github' | 'bitbucket') => request<{ id: number; authorize_url: string; expires_at: string }>('POST', `/oauth/${provider}/start`),
  oauthHandoff: (id: number) => request<OauthHandoff>('GET', `/oauth/handoffs/${id}`),
  oauthRefresh: (provider: 'bitbucket', refresh_token: string) => request<OauthTokens>('POST', `/oauth/${provider}/refresh`, { refresh_token }),
  savedRepos: async () => unwrap<SavedRepository[]>(await request('GET', '/me/repositories?per_page=200'), 'repositories'),
  saveRepo: (i: Partial<SavedRepository>) => request<SavedRepository>('POST', '/me/repositories', i),
  forgetSavedRepo: (id: number) => request<void>('DELETE', `/me/repositories/${id}`),

  board: async (pid: number, f: Record<string, unknown> = {}) => unwrap<Column[]>(await request('GET', `/projects/${pid}/board${q(f)}`), 'columns'),
  columns: async (pid: number) => unwrap<Column[]>(await request('GET', `/projects/${pid}/columns`), 'columns'),
  createColumn: async (pid: number, i: Partial<Column>) => unwrap<Column>(await request('POST', `/projects/${pid}/columns`, i), 'column'),
  updateColumn: async (id: number, i: Partial<Column>) => unwrap<Column>(await request('PATCH', `/columns/${id}`, i), 'column'),
  reorderColumns: (pid: number, column_ids: number[]) => request<Column[]>('PATCH', `/projects/${pid}/columns/reorder`, { column_ids }),
  deleteColumn: (id: number, moveTo?: number) => request<void>('DELETE', `/columns/${id}${moveTo ? `?move_to_column_id=${moveTo}` : ''}`),

  cards: async (pid: number, f: Record<string, unknown> = {}) => unwrap<Card[]>(await request('GET', `/projects/${pid}/cards${q({ per_page: 200, ...f })}`), 'cards'),
  card: async (id: number) => unwrap<Card>(await request('GET', `/cards/${id}`), 'card'),
  cardByKey: async (key: string) => unwrap<Card>(await request('GET', `/cards/by_key/${key}`), 'card'),
  createCard: async (pid: number, i: Partial<Card>) => unwrap<Card>(await request('POST', `/projects/${pid}/cards`, i), 'card'),
  updateCard: async (id: number, i: Partial<Card>) => unwrap<Card>(await request('PATCH', `/cards/${id}`, i), 'card'),
  deleteCard: (id: number) => request<void>('DELETE', `/cards/${id}`),
  moveCard: async (id: number, column_id: number, position: number) => unwrap<Card>(await request('PATCH', `/cards/${id}/move`, { column_id, position }), 'card'),

  links: async (cardId: number) => unwrap<CardLink[]>(await request('GET', `/cards/${cardId}/links`), 'links'),
  addLink: async (cardId: number, i: Partial<CardLink>) => unwrap<CardLink>(await request('POST', `/cards/${cardId}/links`, i), 'link'),
  removeLink: (id: number) => request<void>('DELETE', `/links/${id}`),

  comments: async (cardId: number) => unwrap<Comment[]>(await request('GET', `/cards/${cardId}/comments`), 'comments'),
  addComment: async (cardId: number, body: string) => unwrap<Comment>(await request('POST', `/cards/${cardId}/comments`, { body }), 'comment'),
  deleteComment: (id: number) => request<void>('DELETE', `/comments/${id}`),
  updateComment: (id: number, body: string) => request<Comment>('PATCH', `/comments/${id}`, { body }),

  sprints: async (pid: number) => unwrap<Sprint[]>(await request('GET', `/projects/${pid}/sprints`), 'sprints'),
  createSprint: async (pid: number, i: Partial<Sprint>) => unwrap<Sprint>(await request('POST', `/projects/${pid}/sprints`, i), 'sprint'),
  updateSprint: async (id: number, i: Partial<Sprint>) => unwrap<Sprint>(await request('PATCH', `/sprints/${id}`, i), 'sprint'),
  deleteSprint: (id: number) => request<void>('DELETE', `/sprints/${id}`),

  rules: async (pid: number) => unwrap<Rule[]>(await request('GET', `/projects/${pid}/rules`), 'rules'),
  createRule: async (pid: number, i: Partial<Rule>) => unwrap<Rule>(await request('POST', `/projects/${pid}/rules`, i), 'rule'),
  updateRule: async (id: number, i: Partial<Rule>) => unwrap<Rule>(await request('PATCH', `/rules/${id}`, i), 'rule'),
  deleteRule: (id: number) => request<void>('DELETE', `/rules/${id}`),

  event: (pid: number, e: Record<string, unknown>) => request<any>('POST', `/projects/${pid}/events`, e),
  activities: async (pid: number) => unwrap<Activity[]>(await request('GET', `/projects/${pid}/activities?per_page=100`), 'activities'),
  cardActivities: async (cardId: number) => unwrap<Activity[]>(await request('GET', `/cards/${cardId}/activities`), 'activities'),
  timeline: (pid: number, from?: string, to?: string) => request<{ cards: Card[]; sprints: Sprint[] }>('GET', `/projects/${pid}/timeline${q({ from, to })}`),

  notifications: async (unread = false) => unwrap<Notification[]>(await request('GET', `/notifications${unread ? '?unread=true' : ''}`), 'notifications'),
  readNotification: (id: number) => request<void>('PATCH', `/notifications/${id}/read`),
  readAllNotifications: () => request<void>('POST', '/notifications/read_all'),
}
