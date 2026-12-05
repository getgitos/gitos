// Menú de acciones de una rama (pantalla Ramas y barra lateral).
import { useNavigate } from 'react-router-dom'
import { useStore } from '../lib/store'
import type { Branch } from '../lib/git'
import type { MenuItem } from '../ui/Menu'
import { t } from '../lib/i18n'

export function useBranchMenu() {
  const s = useStore()
  const nav = useNavigate()
  const repo = s.current?.path ?? ''
  const head = s.repoState?.head
    return (b: Branch): MenuItem[] => {
      const name = b.name
      const local = !b.remote
      return [
        { label: 'Checkout', disabled: b.current, onClick: () => s.run(t('Checkout…'), () => s.engine.checkout(repo, name), t('Now on {branch}', { branch: name })) },
        { label: t('Merge into {branch}', { branch: head }), disabled: b.current || !head, onClick: () => s.run(t('Merge…'), () => s.engine.merge(repo, name), (r) => r || t('Merge done')) },
        { label: t('Merge into {branch} (--no-ff)', { branch: head }), disabled: b.current || !head, onClick: () => s.run(t('Merge…'), () => s.engine.merge(repo, name, { noFf: true }), t('Merge done')) },
        { label: t('Rebase {head} onto {branch}', { head, branch: name }), disabled: b.current || s.caps.engine === 'iso', onClick: () => s.run(t('Rebase…'), () => s.engine.rebase(repo, name), t('Rebase done')) },
        { separator: true },
        ...(local
          ? [
              { label: b.upstream ? t('Push') : t('Publish (push -u)'), onClick: () => s.run(t('Push…'), () => s.engine.push(repo, { branch: name, setUpstream: !b.upstream, auth: s.authFor() }), t('Push done')) },
              { label: 'Push --force-with-lease', onClick: () => confirm(t('Force push {branch}?', { branch: name })) && s.run(t('Force pushing…'), () => s.engine.push(repo, { branch: name, force: true, auth: s.authFor() }), t('Force push done')) },
              { label: t('Create pull request'), onClick: () => nav(`/prs/new?head=${encodeURIComponent(name)}`) },
              {
                label: t('Rename…'),
                onClick: () => {
                  const to = prompt(t('New name'), name)
                  if (to && to !== name) s.run(t('Renaming…'), () => s.engine.renameBranch(repo, name, to.trim()), t('Branch renamed'))
                },
              },
              { separator: true },
              { label: t('Delete local branch'), danger: true, disabled: b.current, onClick: () => confirm(t('Delete {branch}?', { branch: name })) && s.run(t('Deleting…'), () => s.engine.deleteBranch(repo, name, true), t('Branch deleted')) },
            ]
          : [
              {
                label: t('Delete on remote'),
                danger: true,
                onClick: () => {
                  const [remote, ...rest] = name.split('/')
                  if (confirm(t('Delete {branch} on {remote}? This affects the whole team.', { branch: rest.join('/'), remote })))
                    s.run(t('Deleting on remote…'), () => s.engine.deleteRemoteBranch(repo, remote, rest.join('/'), s.authFor()), t('Remote branch deleted'))
                },
              },
            ]),
      ]
    }
}
