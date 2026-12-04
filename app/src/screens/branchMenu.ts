// Menú de acciones de una rama (pantalla Ramas y barra lateral).
import { useNavigate } from 'react-router-dom'
import { useStore } from '../lib/store'
import type { Branch } from '../lib/git'
import type { MenuItem } from '../ui/Menu'

export function useBranchMenu() {
  const s = useStore()
  const nav = useNavigate()
  const repo = s.current?.path ?? ''
  const head = s.repoState?.head
    return (b: Branch): MenuItem[] => {
      const name = b.name
      const local = !b.remote
      return [
        { label: 'Checkout', disabled: b.current, onClick: () => s.run('Checkout…', () => s.engine.checkout(repo, name), `Ahora en ${name}`) },
        { label: `Merge en ${head}`, disabled: b.current || !head, onClick: () => s.run('Merge…', () => s.engine.merge(repo, name), (r) => r || 'Merge hecho') },
        { label: `Merge en ${head} (--no-ff)`, disabled: b.current || !head, onClick: () => s.run('Merge…', () => s.engine.merge(repo, name, { noFf: true }), 'Merge hecho') },
        { label: `Rebase ${head} sobre ${name}`, disabled: b.current || s.caps.engine === 'iso', onClick: () => s.run('Rebase…', () => s.engine.rebase(repo, name), 'Rebase hecho') },
        { separator: true },
        ...(local
          ? [
              { label: b.upstream ? 'Push' : 'Publicar (push -u)', onClick: () => s.run('Push…', () => s.engine.push(repo, { branch: name, setUpstream: !b.upstream, auth: s.authFor() }), 'Push listo') },
              { label: 'Push --force-with-lease', onClick: () => confirm(`¿Forzar push de ${name}?`) && s.run('Push forzado…', () => s.engine.push(repo, { branch: name, force: true, auth: s.authFor() }), 'Push forzado listo') },
              { label: 'Crear pull request', onClick: () => nav(`/prs/new?head=${encodeURIComponent(name)}`) },
              {
                label: 'Renombrar…',
                onClick: () => {
                  const to = prompt('Nuevo nombre', name)
                  if (to && to !== name) s.run('Renombrando…', () => s.engine.renameBranch(repo, name, to.trim()), 'Rama renombrada')
                },
              },
              { separator: true },
              { label: 'Borrar rama local', danger: true, disabled: b.current, onClick: () => confirm(`¿Borrar ${name}?`) && s.run('Borrando…', () => s.engine.deleteBranch(repo, name, true), 'Rama borrada') },
            ]
          : [
              {
                label: 'Borrar en el remoto',
                danger: true,
                onClick: () => {
                  const [remote, ...rest] = name.split('/')
                  if (confirm(`¿Borrar ${rest.join('/')} en ${remote}? Afecta a todo el equipo.`))
                    s.run('Borrando en el remoto…', () => s.engine.deleteRemoteBranch(repo, remote, rest.join('/'), s.authFor()), 'Rama remota borrada')
                },
              },
            ]),
      ]
    }
}
