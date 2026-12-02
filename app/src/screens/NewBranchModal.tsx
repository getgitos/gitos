import { useEffect, useState } from 'react'
import { useStore } from '../lib/store'
import { api, type Card } from '../lib/api'
import { branchNameFor, findCardKeys } from '../lib/cards'
import { Modal } from '../ui/Modal'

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
      `Creando ${branch}…`,
      async () => {
        await s.engine.createBranch(repo, branch, base || undefined, checkout)
        if (publish) await s.engine.push(repo, { branch, setUpstream: true, auth: s.authFor() })
        return true
      },
      `Rama ${branch} creada${publish ? ' y publicada' : ''}`,
    )
    if (ok) {
      if (findCardKeys(branch).length) s.reportGitEvent({ type: 'branch_created', branch, provider: s.current?.provider })
      onClose()
    }
  }

  return (
    <Modal
      title="Nueva rama"
      onClose={onClose}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn primary" onClick={create} disabled={!name.trim()}>
            Crear rama
          </button>
        </>
      }
    >
      {s.user && s.project && (
        <div className="field">
          <label>Tarea (opcional) — la rama queda vinculada y la tarjeta se mueve sola</label>
          <select className="select" value={cardKey} onChange={(e) => pickCard(e.target.value)}>
            <option value="">Sin tarea</option>
            {cards.map((c) => (
              <option key={c.id} value={c.key}>
                {c.key} · {c.title}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="field">
        <label>Nombre</label>
        <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value.replace(/\s+/g, '-'))} placeholder="feat/rkm-123-descripcion" onKeyDown={(e) => e.key === 'Enter' && create()} />
      </div>
      <div className="field">
        <label>Desde</label>
        <input className="input" value={base} onChange={(e) => setBase(e.target.value)} placeholder="main, origin/main o un sha" />
      </div>
      <label className="check">
        <input type="checkbox" checked={checkout} onChange={(e) => setCheckout(e.target.checked)} /> Cambiarme a la rama
      </label>
      <label className="check">
        <input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} /> Publicarla en el remoto (push -u)
      </label>
    </Modal>
  )
}
