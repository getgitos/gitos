import { useEffect, useState } from 'react'
import { useStore } from '../lib/store'
import { api, type Card } from '../lib/api'
import { branchNameFor, findCardKeys } from '../lib/cards'
import { Modal } from '../ui/Modal'
import { t } from '../lib/i18n'

export function NewBranchModal({ onClose, from, card: initialCard }: { onClose: () => void; from?: string; card?: Card }) {
  const s = useStore()
  const [name, setName] = useState(initialCard ? branchNameFor(initialCard.key, initialCard.title, initialCard.kind) : '')
  const [base, setBase] = useState(from ?? '')
  const [checkout, setCheckout] = useState(true)
  const [publish, setPublish] = useState(false)
  const [cards, setCards] = useState<Card[]>([])
  const [cardKey, setCardKey] = useState(initialCard?.key ?? '')

  useEffect(() => {
    if (!base && s.repoState) setBase(s.repoState.head ?? s.repoState.headSha ?? 'HEAD')
  }, [s.repoState, base])
  useEffect(() => {
    if (s.user && s.project) api.cards(s.project.id, { parent_id: 'none', per_page: 50 }).then(setCards).catch(() => undefined)
  }, [s.user, s.project])

  const pickCard = (key: string) => {
    setCardKey(key)
    const c = cards.find((x) => x.key === key)
    if (c && !name) setName(branchNameFor(c.key, c.title, c.kind))
    else if (c) setName(branchNameFor(c.key, c.title, c.kind))
  }

  const create = async () => {
    const repo = s.current?.path
    if (!repo || !name.trim()) return
    const branch = name.trim()
    const ok = await s.run(
      t('Creating {branch}…', { branch }),
      async () => {
        await s.engine.createBranch(repo, branch, base || undefined, checkout)
        if (publish) await s.engine.push(repo, { branch, setUpstream: true, auth: s.authFor() })
        return true
      },
      publish ? t('Branch {branch} created and published', { branch }) : t('Branch {branch} created', { branch }),
    )
    if (ok) {
      if (findCardKeys(branch).length) s.reportGitEvent({ type: 'branch_created', branch, provider: s.current?.provider })
      onClose()
    }
  }

  return (
    <Modal
      title={t('New branch')}
      onClose={onClose}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>
            {t('Cancel')}
          </button>
          <button className="btn primary" onClick={create} disabled={!name.trim()}>
            {t('Create branch')}
          </button>
        </>
      }
    >
      {s.user && s.project && (
        <div className="field">
          <label>{t('Task (optional): the branch gets linked and the card moves on its own')}</label>
          <select className="select" value={cardKey} onChange={(e) => pickCard(e.target.value)}>
            <option value="">{t('No task')}</option>
            {cards.map((c) => (
              <option key={c.id} value={c.key}>
                {c.key} · {c.title}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="field">
        <label>{t('Name')}</label>
        <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value.replace(/\s+/g, '-'))} placeholder={t('feat/rkm-123-description')} onKeyDown={(e) => e.key === 'Enter' && create()} />
      </div>
      <div className="field">
        <label>{t('From')}</label>
        <input className="input" value={base} onChange={(e) => setBase(e.target.value)} placeholder={t('main, origin/main or a sha')} />
      </div>
      <label className="check">
        <input type="checkbox" checked={checkout} onChange={(e) => setCheckout(e.target.checked)} /> {t('Switch to the branch')}
      </label>
      <label className="check">
        <input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} /> {t('Publish it to the remote (push -u)')}
      </label>
    </Modal>
  )
}
