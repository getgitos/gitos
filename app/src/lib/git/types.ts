// Contrato común de los motores de git (escritorio: git del sistema; móvil: isomorphic-git).

export interface Auth {
  username: string
  password: string
}

export type FileStatusCode = 'M' | 'A' | 'D' | 'R' | 'C' | 'U' | '?' | 'T'

export interface FileChange {
  path: string
  oldPath?: string
  /** estado en el índice (staged) */
  index: FileStatusCode | ' '
  /** estado en el árbol de trabajo (unstaged) */
  worktree: FileStatusCode | ' '
  conflicted?: boolean
}

export interface RepoState {
  path: string
  name: string
  head: string | null // rama actual (null si detached)
  headSha: string | null
  detached: boolean
  upstream: string | null
  ahead: number
  behind: number
  operation: 'merge' | 'rebase' | 'cherry-pick' | 'revert' | null
  remotes: Remote[]
  files: FileChange[]
}

export interface Remote {
  name: string
  url: string
}

export interface Commit {
  sha: string
  parents: string[]
  author: string
  email: string
  date: number // epoch segundos
  subject: string
  body: string
  refs: string[] // "HEAD -> main", "origin/main", "tag: v1"
}

export interface Branch {
  name: string // main | origin/main
  remote: string | null
  sha: string
  upstream: string | null
  ahead: number
  behind: number
  current: boolean
  date: number
  subject: string
}

export interface Tag {
  name: string
  sha: string
  date: number
  subject: string
}

export interface Worktree {
  path: string
  branch: string | null // null si está en detached HEAD
  sha: string
  main: boolean // el checkout principal del repo
  current: boolean // el que tienes abierto en Gitos
  locked: boolean
}

export interface Stash {
  index: number
  ref: string // stash@{0}
  message: string
  date: number
}

export interface CommitFile {
  path: string
  oldPath?: string
  status: FileStatusCode
  additions: number
  deletions: number
  binary?: boolean
}

export interface BlameLine {
  sha: string
  author: string
  date: number
  summary: string
  line: number
  content: string
}

export interface ReflogEntry {
  sha: string
  ref: string
  message: string
  date: number
}

export interface ConflictVersions {
  base: string | null
  ours: string | null
  theirs: string | null
  merged: string
}

export type RebaseAction = 'pick' | 'reword' | 'squash' | 'fixup' | 'drop' | 'edit'
export interface RebaseStep {
  action: RebaseAction
  sha: string
  subject: string
  message?: string // para reword
}

export interface LogOptions {
  all?: boolean
  ref?: string
  maxCount?: number
  skip?: number
  author?: string
  grep?: string
  path?: string
}

export interface ProgressEvent {
  phase: string
  loaded?: number
  total?: number
}

export interface Capabilities {
  engine: 'cli' | 'iso'
  rebaseInteractive: boolean
  cherryPick: boolean
  revert: boolean
  blame: boolean
  reflog: boolean
  terminal: boolean
  hunkStaging: boolean
  openFolder: boolean
}

export interface GitEngine {
  capabilities(): Promise<Capabilities>
  defaultCloneDir(): Promise<string>
  pickDirectory?(): Promise<string | null>

  clone(url: string, dir: string, auth?: Auth, onProgress?: (e: ProgressEvent) => void): Promise<string>
  init(dir: string, defaultBranch?: string): Promise<string>
  isRepo(dir: string): Promise<boolean>
  /** Borra la carpeta del repo en este dispositivo (en escritorio, a la papelera). */
  deleteRepo(dir: string): Promise<void>
  /** repos git dentro de una carpeta (escritorio) */
  findRepos?(root: string): Promise<string[]>
  /** repos guardados dentro de la app (móvil) */
  localRepos?(): Promise<string[]>

  state(repo: string): Promise<RepoState>
  log(repo: string, opts?: LogOptions): Promise<Commit[]>
  commitFiles(repo: string, sha: string): Promise<CommitFile[]>
  diffFile(repo: string, args: { path: string; sha?: string; staged?: boolean; from?: string; to?: string; context?: number }): Promise<string>
  diffRefs(repo: string, from: string, to: string): Promise<CommitFile[]>

  stage(repo: string, paths: string[]): Promise<void>
  unstage(repo: string, paths: string[]): Promise<void>
  discard(repo: string, paths: string[]): Promise<void>
  stagePatch?(repo: string, patch: string, reverse?: boolean): Promise<void>
  /** Descarta un hunk o líneas del árbol de trabajo. */
  discardPatch?(repo: string, patch: string): Promise<void>
  commit(repo: string, message: string, opts?: { amend?: boolean; author?: { name: string; email: string } }): Promise<string>

  branches(repo: string): Promise<Branch[]>
  createBranch(repo: string, name: string, from?: string, checkout?: boolean): Promise<void>
  deleteBranch(repo: string, name: string, force?: boolean): Promise<void>
  deleteRemoteBranch(repo: string, remote: string, name: string, auth?: Auth): Promise<void>
  renameBranch(repo: string, from: string, to: string): Promise<void>
  checkout(repo: string, ref: string): Promise<void>
  setUpstream(repo: string, branch: string, upstream: string): Promise<void>

  fetch(repo: string, opts?: { remote?: string; prune?: boolean; auth?: Auth }): Promise<void>
  /** Clon superficial (historia recortada): el historial ofrece «Cargar más historia». */
  isShallow?(repo: string): Promise<boolean>
  /** Trae `by` commits más de historia de la rama actual en un clon superficial. */
  deepen?(repo: string, by: number, auth?: Auth): Promise<void>
  pull(repo: string, opts?: { remote?: string; branch?: string; rebase?: boolean; auth?: Auth }): Promise<string>
  push(repo: string, opts?: { remote?: string; branch?: string; force?: boolean; setUpstream?: boolean; tags?: boolean; auth?: Auth }): Promise<string>

  merge(repo: string, ref: string, opts?: { noFf?: boolean; squash?: boolean; message?: string }): Promise<string>
  rebase(repo: string, onto: string): Promise<string>
  rebaseInteractive?(repo: string, base: string, steps: RebaseStep[]): Promise<string>
  abortOperation(repo: string): Promise<void>
  continueOperation(repo: string): Promise<string>
  cherryPick?(repo: string, sha: string): Promise<string>
  revert?(repo: string, sha: string): Promise<string>
  reset(repo: string, ref: string, mode: 'soft' | 'mixed' | 'hard'): Promise<void>

  conflictVersions(repo: string, path: string): Promise<ConflictVersions>
  resolveConflict(repo: string, path: string, content: string): Promise<void>

  stashes(repo: string): Promise<Stash[]>
  stashPush(repo: string, message?: string, includeUntracked?: boolean): Promise<void>
  stashApply(repo: string, index: number, pop?: boolean): Promise<void>
  stashDrop(repo: string, index: number): Promise<void>

  tags(repo: string): Promise<Tag[]>
  createTag(repo: string, name: string, ref?: string, message?: string): Promise<void>
  deleteTag(repo: string, name: string): Promise<void>

  /** git worktree (solo escritorio) */
  worktrees?(repo: string): Promise<Worktree[]>
  addWorktree?(repo: string, dir: string, branch: string, opts?: { create?: boolean; from?: string }): Promise<string>
  removeWorktree?(repo: string, dir: string, force?: boolean): Promise<void>

  remotes(repo: string): Promise<Remote[]>
  addRemote(repo: string, name: string, url: string): Promise<void>
  removeRemote(repo: string, name: string): Promise<void>

  blame?(repo: string, path: string, ref?: string): Promise<BlameLine[]>
  fileLog(repo: string, path: string): Promise<Commit[]>
  reflog?(repo: string): Promise<ReflogEntry[]>
  readFile(repo: string, path: string, ref?: string): Promise<string>
  writeFile(repo: string, path: string, content: string): Promise<void>
  listFiles(repo: string, ref?: string): Promise<string[]>
  config(repo: string | null, key: string, value?: string): Promise<string | null>
  exec?(repo: string, command: string): Promise<{ code: number; stdout: string; stderr: string }>
}
