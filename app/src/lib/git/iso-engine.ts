// Motor móvil (iOS/Android): isomorphic-git sobre un sistema de archivos en IndexedDB (LightningFS)
// y HTTP nativo (plugin GitosHttp) para hablar con GitHub/Bitbucket sin CORS.
import { t } from '../i18n'
import git from 'isomorphic-git'
import LightningFS from '@isomorphic-git/lightning-fs'
import { createTwoFilesPatch, diffLines } from 'diff'
import { Buffer } from 'buffer'
import { nativeHttp } from './native-http'
import type {
  Auth, Branch, Capabilities, Commit, CommitFile, ConflictVersions, FileChange, FileStatusCode, GitEngine, LogOptions,
  ProgressEvent, Remote, RepoState, Stash, Tag,
} from './types'

;(globalThis as any).Buffer ??= Buffer

const lfs = new LightningFS('gitos')
const fs = lfs
const pfs = lfs.promises
const http = nativeHttp

const ROOT = '/repos'
// El celular clona solo la rama por defecto con los últimos SHALLOW_DEPTH commits y sin tags:
// un repo como Rankmi/app pesa 5 GB con toda su historia y 2.300 ramas (en IndexedDB y con
// JavaScript no termina nunca); así baja ~110 MB. «Cargar más historia» profundiza a pedido.
const SHALLOW_DEPTH = 100
const isShallowDir = (dir: string) => exists(`${dir}/.git/shallow`)
// Caché de isomorphic-git por repo: sin ella cada lectura vuelve a cargar el índice del packfile
// (300 commits: ~6 s → ~0,1 s). Los packs nuevos de un fetch tienen otro nombre, así que no queda obsoleta.
const caches = new Map<string, object>()
const cacheFor = (dir: string) => {
  let c = caches.get(dir)
  if (!c) caches.set(dir, (c = {}))
  return c
}
const enc = new TextDecoder()
const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904'

class Unsupported extends Error {
  constructor(what: string) {
    super(t('{what} is available in Gitos for desktop (macOS/Windows).', { what }))
  }
}

async function author(dir: string) {
  const name = (await git.getConfig({ fs, dir, path: 'user.name' })) || localStorage.getItem('gitos.git.user.name') || 'Gitos'
  const email = (await git.getConfig({ fs, dir, path: 'user.email' })) || localStorage.getItem('gitos.git.user.email') || 'gitos@localhost'
  return { name, email }
}

const onAuthFor = (auth?: Auth) => (auth ? () => ({ username: auth.username, password: auth.password }) : undefined)

async function exists(p: string) {
  try {
    await pfs.stat(p)
    return true
  } catch {
    return false
  }
}

async function rmrf(p: string) {
  let st: any
  try {
    st = await pfs.lstat(p)
  } catch {
    return
  }
  if (st.isDirectory()) {
    for (const e of await pfs.readdir(p)) await rmrf(`${p}/${e}`)
    await pfs.rmdir(p)
  } else await pfs.unlink(p)
}

// Archivo junto a la carpeta mientras se clona: si sigue ahí, el clon no terminó.
const cloningMark = (dir: string) => `${dir.replace(/\/$/, '')}.gitos-cloning`

// Un repo usable: tiene .git, no quedó a medio clonar y HEAD apunta a un commit legible.
// Sin commits solo vale si es un repo nuevo (sin remoto); con remoto y sin commits es un clon cortado.
async function validRepo(dir: string) {
  if (!(await exists(`${dir}/.git`)) || (await exists(cloningMark(dir)))) return false
  let oid: string
  try {
    oid = await git.resolveRef({ fs, dir, ref: 'HEAD' })
  } catch {
    return !(await git.listRemotes({ fs, dir }).catch(() => [])).length
  }
  try {
    await git.readCommit({ fs, dir, cache: cacheFor(dir), oid })
    return true
  } catch {
    return false
  }
}

async function mkdirp(p: string) {
  const parts = p.split('/').filter(Boolean)
  let cur = ''
  for (const part of parts) {
    cur += '/' + part
    if (!(await exists(cur))) await pfs.mkdir(cur)
  }
}

function statusFromMatrix(head: number, workdir: number, stage: number): { index: FileStatusCode | ' '; worktree: FileStatusCode | ' ' } {
  let index: FileStatusCode | ' ' = ' '
  if (head === 0) index = stage === 0 ? ' ' : 'A'
  else if (stage === 0) index = 'D'
  else if (stage === 1) index = ' '
  else if (stage === 2) index = workdir === 1 ? ' ' : 'M'
  else index = 'M'
  let worktree: FileStatusCode | ' ' = ' '
  if (workdir === 0) worktree = stage === 0 ? ' ' : 'D'
  else if (stage === 0) worktree = '?'
  else if (stage === 1) worktree = workdir === 1 ? ' ' : 'M'
  else if (stage === 3) worktree = 'M'
  return { index, worktree }
}

async function refsBySha(dir: string): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>()
  const add = (sha: string, label: string) => map.set(sha, [...(map.get(sha) ?? []), label])
  const current = await git.currentBranch({ fs, dir }).catch(() => undefined)
  const headSha = await git.resolveRef({ fs, dir, ref: 'HEAD' }).catch(() => null)
  for (const b of await git.listBranches({ fs, dir })) {
    const sha = await git.resolveRef({ fs, dir, ref: b }).catch(() => null)
    if (sha) add(sha, b === current ? `HEAD -> ${b}` : b)
  }
  if (!current && headSha) add(headSha, 'HEAD')
  for (const r of await git.listRemotes({ fs, dir })) {
    for (const b of await git.listBranches({ fs, dir, remote: r.remote })) {
      if (b === 'HEAD') continue
      const sha = await git.resolveRef({ fs, dir, ref: `refs/remotes/${r.remote}/${b}` }).catch(() => null)
      if (sha) add(sha, `${r.remote}/${b}`)
    }
  }
  for (const t of await git.listTags({ fs, dir })) {
    const oid = await git.resolveRef({ fs, dir, ref: `refs/tags/${t}` }).catch(() => null)
    if (!oid) continue
    let sha = oid
    try {
      const tag = await git.readTag({ fs, dir, cache: cacheFor(dir), oid })
      sha = tag.tag.object
    } catch { /* tag liviano */ }
    add(sha, `tag: ${t}`)
  }
  return map
}

async function walkCommits(dir: string, tips: string[], max: number, skip = 0): Promise<Commit[]> {
  const refs = await refsBySha(dir)
  const seen = new Set<string>()
  const queue: { sha: string; date: number; c: any }[] = []
  const push = async (sha: string) => {
    if (seen.has(sha)) return
    seen.add(sha)
    try {
      const c = await git.readCommit({ fs, dir, cache: cacheFor(dir), oid: sha })
      const item = { sha, date: c.commit.committer.timestamp, c }
      let i = queue.length
      while (i > 0 && queue[i - 1].date < item.date) i--
      queue.splice(i, 0, item)
    } catch { /* objeto faltante (clon superficial) */ }
  }
  for (const t of tips) await push(t)
  const out: Commit[] = []
  let skipped = 0
  while (queue.length && out.length < max) {
    const { sha, c } = queue.shift()!
    const [subject, ...rest] = c.commit.message.split('\n')
    if (skipped < skip) skipped++
    else
      out.push({
        sha,
        parents: c.commit.parent,
        author: c.commit.author.name,
        email: c.commit.author.email,
        date: c.commit.author.timestamp,
        subject,
        body: rest.join('\n').trim(),
        refs: refs.get(sha) ?? [],
      })
    for (const p of c.commit.parent) await push(p)
  }
  return out
}

async function aheadBehind(dir: string, local: string, remote: string) {
  const [a, b] = await Promise.all([
    git.log({ fs, dir, cache: cacheFor(dir), ref: local, depth: 500 }).catch(() => []),
    git.log({ fs, dir, cache: cacheFor(dir), ref: remote, depth: 500 }).catch(() => []),
  ])
  const as = new Set(a.map((c) => c.oid))
  const bs = new Set(b.map((c) => c.oid))
  return { ahead: a.filter((c) => !bs.has(c.oid)).length, behind: b.filter((c) => !as.has(c.oid)).length }
}

async function upstreamOf(dir: string, branch: string) {
  const remote = await git.getConfig({ fs, dir, path: `branch.${branch}.remote` })
  const merge = await git.getConfig({ fs, dir, path: `branch.${branch}.merge` })
  if (!remote || !merge) return null
  return `${remote}/${String(merge).replace('refs/heads/', '')}`
}

async function readAt(dir: string, ref: string, filepath: string): Promise<string | null> {
  try {
    const oid = await git.resolveRef({ fs, dir, ref }).catch(() => ref)
    const { blob } = await git.readBlob({ fs, dir, cache: cacheFor(dir), oid, filepath })
    return enc.decode(blob)
  } catch {
    return null
  }
}

async function readStaged(dir: string, filepath: string): Promise<string | null> {
  let out: string | null = null
  await git.walk({
    cache: cacheFor(dir),
    fs,
    dir,
    trees: [git.STAGE()],
    map: async (p, [entry]) => {
      if (p === filepath && entry) {
        const content = await entry.content()
        out = content ? enc.decode(content) : ''
      }
      return null
    },
  })
  return out
}

function patch(path: string, a: string | null, b: string | null, context = 3) {
  return createTwoFilesPatch(a === null ? '/dev/null' : `a/${path}`, b === null ? '/dev/null' : `b/${path}`, a ?? '', b ?? '', '', '', { context })
    .split('\n')
    .slice(2)
    .join('\n')
}

async function treeDiff(dir: string, from: string, to: string): Promise<CommitFile[]> {
  const files: CommitFile[] = []
  const trees = [from === EMPTY_TREE ? git.TREE({ ref: EMPTY_TREE }) : git.TREE({ ref: from }), git.TREE({ ref: to })]
  await git.walk({
    cache: cacheFor(dir),
    fs,
    dir,
    trees,
    map: async (filepath, [a, b]) => {
      if (filepath === '.') return true
      const ta = a ? await a.type() : undefined
      const tb = b ? await b.type() : undefined
      if (ta === 'tree' || tb === 'tree') return true
      const oa = a ? await a.oid() : undefined
      const ob = b ? await b.oid() : undefined
      if (oa === ob) return null
      const ca = a ? enc.decode((await a.content()) ?? new Uint8Array()) : ''
      const cb = b ? enc.decode((await b.content()) ?? new Uint8Array()) : ''
      let additions = 0
      let deletions = 0
      if (ca.length + cb.length < 400_000) {
        for (const part of diffLines(ca, cb)) {
          if (part.added) additions += part.count ?? 0
          if (part.removed) deletions += part.count ?? 0
        }
      }
      files.push({ path: filepath, status: !a ? 'A' : !b ? 'D' : 'M', additions, deletions })
      return null
    },
  }).catch(async (e) => {
    if (from === EMPTY_TREE) {
      // TREE vacío no existe como objeto: listar archivos del commit como agregados
      for (const f of await git.listFiles({ fs, dir, ref: to })) {
        const c = (await readAt(dir, to, f)) ?? ''
        files.push({ path: f, status: 'A', additions: c.split('\n').length, deletions: 0 })
      }
    } else throw e
  })
  return files
}

export function createIsoEngine(): GitEngine {
  const engine: GitEngine = {
    async capabilities(): Promise<Capabilities> {
      return { engine: 'iso', rebaseInteractive: false, cherryPick: false, revert: false, blame: false, reflog: false, terminal: false, hunkStaging: false, openFolder: false }
    },
    async defaultCloneDir() {
      return ROOT
    },
    async clone(url, dir, auth, onProgress?: (e: ProgressEvent) => void) {
      const mark = cloningMark(dir)
      // Restos de un clon que se cortó (app cerrada, sin memoria, sin red): se limpian solos.
      if (dir.startsWith(ROOT + '/') && (await exists(dir)) && ((await exists(mark)) || !(await validRepo(dir)))) {
        await rmrf(dir)
        await rmrf(mark)
      }
      await mkdirp(dir)
      if ((await pfs.readdir(dir)).length) throw new Error(t('The folder {dir} already exists', { dir }))
      await pfs.writeFile(mark, url)
      try {
        await git.clone({
          fs,
          http,
          dir,
          url,
          onAuth: onAuthFor(auth),
          onProgress: (p) => onProgress?.({ phase: p.phase, loaded: p.loaded, total: p.total }),
          singleBranch: true,
          depth: SHALLOW_DEPTH,
          noTags: true,
        })
      } catch (e) {
        await rmrf(dir)
        await rmrf(mark)
        throw e
      }
      await rmrf(mark)
      return dir
    },
    async localRepos() {
      if (!(await exists(ROOT))) return []
      const out: string[] = []
      for (const name of await pfs.readdir(ROOT)) {
        const dir = `${ROOT}/${name}`
        if (!name.startsWith('.') && (await validRepo(dir))) out.push(dir)
      }
      return out
    },
    async init(dir, defaultBranch = 'main') {
      await mkdirp(dir)
      await git.init({ fs, dir, defaultBranch })
      return dir
    },
    async isRepo(dir) {
      return validRepo(dir)
    },
    deleteRepo: deleteLocalRepo,
    async state(dir): Promise<RepoState> {
      const head = (await git.currentBranch({ fs, dir }).catch(() => undefined)) ?? null
      const headSha = await git.resolveRef({ fs, dir, ref: 'HEAD' }).catch(() => null)
      const matrix = await git.statusMatrix({ fs, dir })
      const files: FileChange[] = []
      for (const [filepath, h, w, s] of matrix) {
        const st = statusFromMatrix(h, w, s)
        if (st.index === ' ' && st.worktree === ' ') continue
        files.push({ path: filepath, ...st })
      }
      const upstream = head ? await upstreamOf(dir, head) : null
      const ab = head && upstream ? await aheadBehind(dir, head, upstream) : { ahead: 0, behind: 0 }
      return {
        path: dir,
        name: dir.split('/').pop() || dir,
        head,
        headSha,
        detached: !head,
        upstream,
        ...ab,
        operation: null,
        remotes: await engine.remotes(dir),
        files,
      }
    },
    async log(dir, o: LogOptions = {}) {
      let tips: string[] = []
      if (o.ref) tips = [await git.resolveRef({ fs, dir, ref: o.ref })]
      else if (o.all === false) tips = [await git.resolveRef({ fs, dir, ref: 'HEAD' })]
      else {
        const refs = await refsBySha(dir)
        tips = [...refs.keys()]
      }
      if (o.path) {
        const list = await git.log({ fs, dir, cache: cacheFor(dir), ref: o.ref ?? 'HEAD', filepath: o.path, depth: o.maxCount ?? 200 })
        return list.map((c) => {
          const [subject, ...rest] = c.commit.message.split('\n')
          return { sha: c.oid, parents: c.commit.parent, author: c.commit.author.name, email: c.commit.author.email, date: c.commit.author.timestamp, subject, body: rest.join('\n').trim(), refs: [] }
        })
      }
      let commits = await walkCommits(dir, tips, (o.maxCount ?? 400) + (o.skip ?? 0), o.skip)
      if (o.author) commits = commits.filter((c) => c.author.toLowerCase().includes(o.author!.toLowerCase()) || c.email.includes(o.author!))
      if (o.grep) commits = commits.filter((c) => (c.subject + c.body).toLowerCase().includes(o.grep!.toLowerCase()))
      return commits
    },
    async commitFiles(dir, sha) {
      const c = await git.readCommit({ fs, dir, cache: cacheFor(dir), oid: sha })
      return treeDiff(dir, c.commit.parent[0] ?? EMPTY_TREE, sha)
    },
    async diffFile(dir, a) {
      if (a.from && a.to) return patch(a.path, await readAt(dir, a.from, a.path), await readAt(dir, a.to, a.path))
      if (a.sha) {
        const c = await git.readCommit({ fs, dir, cache: cacheFor(dir), oid: a.sha })
        const parent = c.commit.parent[0]
        return patch(a.path, parent ? await readAt(dir, parent, a.path) : null, await readAt(dir, a.sha, a.path))
      }
      const headContent = await readAt(dir, 'HEAD', a.path)
      const staged = await readStaged(dir, a.path)
      if (a.staged) return patch(a.path, headContent, staged, a.context)
      const work = (await exists(`${dir}/${a.path}`)) ? enc.decode(await pfs.readFile(`${dir}/${a.path}`) as Uint8Array) : null
      return patch(a.path, staged ?? headContent, work, a.context)
    },
    async diffRefs(dir, from, to) {
      return treeDiff(dir, await git.resolveRef({ fs, dir, ref: from }).catch(() => from), await git.resolveRef({ fs, dir, ref: to }).catch(() => to))
    },
    async stage(dir, paths) {
      for (const p of paths) {
        if (await exists(`${dir}/${p}`)) await git.add({ fs, dir, filepath: p })
        else await git.remove({ fs, dir, filepath: p })
      }
    },
    async unstage(dir, paths) {
      for (const p of paths) await git.resetIndex({ fs, dir, filepath: p })
    },
    async discard(dir, paths) {
      const matrix = await git.statusMatrix({ fs, dir, filepaths: paths })
      const tracked: string[] = []
      for (const [p, h] of matrix) {
        if (h === 0) await rmrf(`${dir}/${p}`)
        else tracked.push(p)
      }
      if (tracked.length) await git.checkout({ fs, dir, force: true, filepaths: tracked })
    },
    async commit(dir, message, o = {}) {
      return git.commit({ fs, dir, message, author: o.author ?? (await author(dir)), amend: o.amend })
    },
    async branches(dir) {
      const current = await git.currentBranch({ fs, dir }).catch(() => undefined)
      const out: Branch[] = []
      const info = async (ref: string) => {
        const sha = await git.resolveRef({ fs, dir, ref })
        const c = await git.readCommit({ fs, dir, cache: cacheFor(dir), oid: sha })
        return { sha, date: c.commit.committer.timestamp, subject: c.commit.message.split('\n')[0] }
      }
      for (const b of await git.listBranches({ fs, dir })) {
        const upstream = await upstreamOf(dir, b)
        const ab = upstream ? await aheadBehind(dir, b, upstream) : { ahead: 0, behind: 0 }
        out.push({ name: b, remote: null, upstream, current: b === current, ...ab, ...(await info(b)) })
      }
      for (const r of await git.listRemotes({ fs, dir })) {
        for (const b of await git.listBranches({ fs, dir, remote: r.remote })) {
          if (b === 'HEAD') continue
          const i = await info(`refs/remotes/${r.remote}/${b}`).catch(() => null)
          if (i) out.push({ name: `${r.remote}/${b}`, remote: r.remote, upstream: null, current: false, ahead: 0, behind: 0, ...i })
        }
      }
      return out
    },
    async createBranch(dir, name, from, checkout = true) {
      const object = from ? await git.resolveRef({ fs, dir, ref: from }).catch(() => from) : undefined
      await git.branch({ fs, dir, ref: name, object, checkout: false })
      if (checkout) await git.checkout({ fs, dir, ref: name })
    },
    async deleteBranch(dir, name) {
      await git.deleteBranch({ fs, dir, ref: name })
    },
    async deleteRemoteBranch(dir, remote, name, auth) {
      await git.push({ fs, http, dir, remote, ref: name, delete: true, onAuth: onAuthFor(auth) })
    },
    async renameBranch(dir, from, to) {
      await git.renameBranch({ fs, dir, oldref: from, ref: to })
    },
    async checkout(dir, ref) {
      const remotes = (await git.listRemotes({ fs, dir })).map((r) => r.remote)
      const remote = remotes.find((r) => ref.startsWith(r + '/'))
      if (remote) {
        const local = ref.slice(remote.length + 1)
        const locals = await git.listBranches({ fs, dir })
        if (!locals.includes(local)) {
          await git.branch({ fs, dir, ref: local, object: await git.resolveRef({ fs, dir, ref: `refs/remotes/${ref}` }) })
          await git.setConfig({ fs, dir, path: `branch.${local}.remote`, value: remote })
          await git.setConfig({ fs, dir, path: `branch.${local}.merge`, value: `refs/heads/${local}` })
        }
        await git.checkout({ fs, dir, ref: local })
        return
      }
      await git.checkout({ fs, dir, ref })
    },
    async setUpstream(dir, branch, upstream) {
      const [remote, ...rest] = upstream.split('/')
      await git.setConfig({ fs, dir, path: `branch.${branch}.remote`, value: remote })
      await git.setConfig({ fs, dir, path: `branch.${branch}.merge`, value: `refs/heads/${rest.join('/')}` })
    },
    async fetch(dir, o = {}) {
      if (await isShallowDir(dir)) {
        // Clon superficial: solo la rama actual, sin tags ni el resto de las ramas del servidor.
        const branch = await git.currentBranch({ fs, dir }).catch(() => undefined)
        const upstream = branch ? await upstreamOf(dir, branch) : null
        const remote = o.remote ?? upstream?.split('/')[0] ?? 'origin'
        const ref = upstream?.split('/').slice(1).join('/') ?? branch
        await git.fetch({ fs, http, dir, remote, ref, singleBranch: true, depth: SHALLOW_DEPTH, tags: false, onAuth: onAuthFor(o.auth) })
        return
      }
      const remotes = o.remote ? [o.remote] : (await git.listRemotes({ fs, dir })).map((r) => r.remote)
      for (const remote of remotes) await git.fetch({ fs, http, dir, remote, prune: o.prune !== false, tags: true, onAuth: onAuthFor(o.auth) })
    },
    async isShallow(dir) {
      return isShallowDir(dir)
    },
    async deepen(dir, by, auth) {
      const branch = await git.currentBranch({ fs, dir }).catch(() => undefined)
      const upstream = branch ? await upstreamOf(dir, branch) : null
      const remote = upstream?.split('/')[0] ?? 'origin'
      const ref = upstream?.split('/').slice(1).join('/') ?? branch
      await git.fetch({ fs, http, dir, remote, ref, singleBranch: true, depth: Math.max(1, Math.floor(by)), relative: true, tags: false, onAuth: onAuthFor(auth) })
      caches.delete(dir)
    },
    async pull(dir, o = {}) {
      if (o.rebase) throw new Unsupported(t('Pull with rebase'))
      const branch = await git.currentBranch({ fs, dir })
      if (!branch) throw new Error(t('HEAD is detached: check out a branch to pull'))
      const upstream = await upstreamOf(dir, branch)
      const remote = o.remote ?? upstream?.split('/')[0] ?? 'origin'
      const remoteRef = o.branch ?? upstream?.split('/').slice(1).join('/') ?? branch
      const shallow = await isShallowDir(dir)
      await git.fetch({ fs, http, dir, remote, ref: remoteRef, singleBranch: shallow, ...(shallow ? { depth: SHALLOW_DEPTH } : {}), tags: !shallow, onAuth: onAuthFor(o.auth) })
      const r = await git.merge({ fs, dir, ours: branch, theirs: `refs/remotes/${remote}/${remoteRef}`, author: await author(dir), fastForward: true, abortOnConflict: true })
      await git.checkout({ fs, dir, ref: branch })
      return r.fastForward ? 'Fast-forward' : r.alreadyMerged ? t('Already up to date') : t('Merge done')
    },
    async push(dir, o = {}) {
      const branch = o.branch ?? (await git.currentBranch({ fs, dir }))
      if (!branch) throw new Error(t('HEAD is detached'))
      const upstream = await upstreamOf(dir, branch)
      const remote = o.remote ?? upstream?.split('/')[0] ?? 'origin'
      const remoteRef = upstream?.split('/').slice(1).join('/') ?? branch
      const r = await git.push({ fs, http, dir, remote, ref: branch, remoteRef, force: o.force, onAuth: onAuthFor(o.auth) })
      if (!r.ok) throw new Error(r.error || t('Push rejected'))
      if (!upstream || o.setUpstream) await engine.setUpstream(dir, branch, `${remote}/${branch}`)
      if (o.tags) for (const t of await git.listTags({ fs, dir })) await git.push({ fs, http, dir, remote, ref: t, onAuth: onAuthFor(o.auth) })
      return `${branch} → ${remote}/${remoteRef}`
    },
    async merge(dir, ref, o = {}) {
      if (o.squash) throw new Unsupported(t('Squash merge'))
      const ours = await git.currentBranch({ fs, dir })
      if (!ours) throw new Error(t('HEAD is detached'))
      const r = await git.merge({ fs, dir, ours, theirs: ref, author: await author(dir), fastForward: !o.noFf, message: o.message, abortOnConflict: true })
      await git.checkout({ fs, dir, ref: ours })
      return r.fastForward ? 'Fast-forward' : r.alreadyMerged ? t('Already merged') : `Merge ${r.oid?.slice(0, 7)}`
    },
    async rebase() {
      throw new Unsupported(t('Rebase'))
    },
    async abortOperation() {},
    async continueOperation() {
      return ''
    },
    async reset(dir, ref, mode) {
      const branch = await git.currentBranch({ fs, dir })
      const sha = await git.resolveRef({ fs, dir, ref }).catch(() => ref)
      if (branch) await git.writeRef({ fs, dir, ref: `refs/heads/${branch}`, value: sha, force: true })
      else await git.writeRef({ fs, dir, ref: 'HEAD', value: sha, force: true })
      if (mode === 'soft') return
      if (mode === 'hard') {
        await git.checkout({ fs, dir, ref: branch ?? sha, force: true })
        return
      }
      for (const [p] of await git.statusMatrix({ fs, dir })) await git.resetIndex({ fs, dir, filepath: p })
    },
    async conflictVersions(dir, p): Promise<ConflictVersions> {
      const merged = (await exists(`${dir}/${p}`)) ? enc.decode(await pfs.readFile(`${dir}/${p}`) as Uint8Array) : ''
      return { base: null, ours: await readAt(dir, 'HEAD', p), theirs: null, merged }
    },
    async resolveConflict(dir, p, content) {
      await pfs.writeFile(`${dir}/${p}`, content, 'utf8')
      await git.add({ fs, dir, filepath: p })
    },
    async stashes(dir): Promise<Stash[]> {
      const list = (await (git as any).stash({ fs, dir, op: 'list' })) as string[] | undefined
      return (list ?? []).map((m: string, i: number) => ({ index: i, ref: `stash@{${i}}`, message: m, date: 0 }))
    },
    async stashPush(dir, message) {
      await (git as any).stash({ fs, dir, op: 'push', message })
    },
    async stashApply(dir, index, pop) {
      await (git as any).stash({ fs, dir, op: pop ? 'pop' : 'apply', refIdx: index })
    },
    async stashDrop(dir, index) {
      await (git as any).stash({ fs, dir, op: 'drop', refIdx: index })
    },
    async tags(dir) {
      const out: Tag[] = []
      for (const t of await git.listTags({ fs, dir })) {
        const oid = await git.resolveRef({ fs, dir, ref: `refs/tags/${t}` })
        let sha = oid
        let subject = ''
        let date = 0
        try {
          const tag = await git.readTag({ fs, dir, cache: cacheFor(dir), oid })
          sha = tag.tag.object
          subject = tag.tag.message.split('\n')[0]
          date = tag.tag.tagger.timestamp
        } catch {
          const c = await git.readCommit({ fs, dir, cache: cacheFor(dir), oid }).catch(() => null)
          if (c) {
            subject = c.commit.message.split('\n')[0]
            date = c.commit.committer.timestamp
          }
        }
        out.push({ name: t, sha, subject, date })
      }
      return out.sort((a, b) => b.date - a.date)
    },
    async createTag(dir, name, ref, message) {
      const object = ref ? await git.resolveRef({ fs, dir, ref }).catch(() => ref) : undefined
      if (message) await git.annotatedTag({ fs, dir, ref: name, message, object, tagger: await author(dir) })
      else await git.tag({ fs, dir, ref: name, object })
    },
    async deleteTag(dir, name) {
      await git.deleteTag({ fs, dir, ref: name })
    },
    async remotes(dir): Promise<Remote[]> {
      return (await git.listRemotes({ fs, dir })).map((r) => ({ name: r.remote, url: r.url }))
    },
    async addRemote(dir, name, url) {
      await git.addRemote({ fs, dir, remote: name, url })
    },
    async removeRemote(dir, name) {
      await git.deleteRemote({ fs, dir, remote: name })
    },
    async fileLog(dir, p) {
      return engine.log(dir, { path: p, maxCount: 200 })
    },
    async readFile(dir, p, ref) {
      if (ref) return (await readAt(dir, ref, p)) ?? ''
      return enc.decode(await pfs.readFile(`${dir}/${p}`) as Uint8Array)
    },
    async writeFile(dir, p, content) {
      const parent = `${dir}/${p}`.split('/').slice(0, -1).join('/')
      await mkdirp(parent)
      await pfs.writeFile(`${dir}/${p}`, content, 'utf8')
    },
    async listFiles(dir, ref) {
      if (ref) return git.listFiles({ fs, dir, ref })
      const m = await git.statusMatrix({ fs, dir })
      return m.filter(([, , w]) => w !== 0).map(([p]) => p)
    },
    async config(dir, key, value) {
      if (!dir) {
        if (value !== undefined) {
          localStorage.setItem('gitos.git.' + key, value)
          return value
        }
        return localStorage.getItem('gitos.git.' + key)
      }
      if (value !== undefined) {
        await git.setConfig({ fs, dir, path: key, value })
        return value
      }
      const v = await git.getConfig({ fs, dir, path: key })
      return v === undefined ? null : String(v)
    },
  }
  return engine
}

/** Lista los repos guardados en el dispositivo. */
export async function listLocalRepos(): Promise<string[]> {
  await mkdirp(ROOT)
  const out: string[] = []
  for (const e of await pfs.readdir(ROOT)) if (await exists(`${ROOT}/${e}/.git`)) out.push(`${ROOT}/${e}`)
  return out
}

export async function deleteLocalRepo(dir: string) {
  if (!dir.startsWith(ROOT + '/')) throw new Error(t('Invalid path'))
  await rmrf(dir)
}
