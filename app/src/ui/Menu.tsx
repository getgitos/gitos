import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

export interface MenuItem {
  label?: string
  onClick?: () => void
  danger?: boolean
  disabled?: boolean
  separator?: boolean
  icon?: ReactNode
}

const Ctx = createContext<(e: { clientX: number; clientY: number }, items: MenuItem[]) => void>(() => {})
export const useMenu = () => useContext(Ctx)

export function MenuProvider({ children }: { children: ReactNode }) {
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null)
  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(null)
    window.addEventListener('click', close)
    window.addEventListener('scroll', close, true)
    window.addEventListener('keydown', close)
    return () => {
      window.removeEventListener('click', close)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('keydown', close)
    }
  }, [menu])
  const open = (e: { clientX: number; clientY: number }, items: MenuItem[]) => {
    const x = Math.min(e.clientX, window.innerWidth - 240)
    const y = Math.min(e.clientY, window.innerHeight - items.length * 36 - 20)
    setTimeout(() => setMenu({ x, y: Math.max(8, y), items }), 0)
  }
  return (
    <Ctx.Provider value={open}>
      {children}
      {menu && (
        <div className="menu" style={{ left: menu.x, top: menu.y }} onClick={(e) => e.stopPropagation()}>
          {menu.items.map((it, i) =>
            it.separator ? (
              <hr key={i} />
            ) : (
              <button
                key={i}
                className={it.danger ? 'danger' : ''}
                disabled={it.disabled}
                style={it.disabled ? { opacity: 0.4 } : undefined}
                onClick={() => {
                  setMenu(null)
                  it.onClick?.()
                }}
              >
                {it.icon}
                {it.label}
              </button>
            ),
          )}
        </div>
      )}
    </Ctx.Provider>
  )
}
