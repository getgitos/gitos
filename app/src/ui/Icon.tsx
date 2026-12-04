// Íconos de trazo del diseño de Gitos.
const P: Record<string, string> = {
  logo: 'M19.07 4.93A10 10 0 1 0 22 12H14.5|c14.5,12,1.1|c19.07,4.93,1.1', // G de rama (brand/logo.svg)
  branch: 'M6 8v8M18 8c0 5-12 4-12 8|c6,6,2|c18,6,2|c6,18,2',
  commit: 'M3 12h6M15 12h6|c12,12,3',
  pull: 'M12 4v12M6 10l6 6 6-6M5 20h14',
  push: 'M12 20V8M6 14l6-6 6 6M5 4h14',
  fetch: 'M21 12a9 9 0 1 1-3-6.7M21 4v5h-5',
  stash: 'M4 4h16v6H4zM4 14h16v6H4z',
  search: 'm20 20-3.5-3.5|c11,11,7',
  chevron: 'm6 9 6 6 6-6',
  right: 'm9 6 6 6-6 6',
  left: 'm15 6-6 6 6 6',
  plus: 'M12 5v14M5 12h14',
  x: 'M6 6l12 12M18 6 6 18',
  check: 'm5 12 5 5 9-10',
  copy: 'M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3|r8,8,12,12,2',
  pr: 'M6 8v8M18 16V9a3 3 0 0 0-3-3h-4M13 3l-2 3 2 3|c6,6,2|c6,18,2|c18,18,2',
  merge: 'M6 8v8M6 8c0 6 6 6 12 8|c6,6,2|c6,18,2|c18,16,2',
  home: 'M3 11 12 4l9 7M5 10v10h14V10',
  history: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 8v4l3 2',
  changes: 'M12 3v18M3 12h18',
  board: 'M4 4h5v16H4zM10 4h5v10h-5zM16 4h4v13h-4z',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  calendar: 'M8 3v4M16 3v4M3 9h18|r3,5,18,16,2',
  gantt: 'M4 6h8M8 12h10M6 18h7',
  issue: 'M12 8v4M12 16h.01|c12,12,9',
  tag: 'M3 12V3h9l9 9-9 9zM7.5 7.5h.01',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z',
  bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2|c12,7,4',
  users: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75|c9,7,4',
  laptop: 'M4 5h16v11H4zM2 19h20',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  file: 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6',
  trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6',
  edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  undo: 'M3 7v6h6M21 17a9 9 0 0 0-15-6.7L3 13',
  terminal: 'm4 17 6-6-6-6M12 19h8',
  link: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7',
  external: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  lock: 'M7 11V7a5 5 0 0 1 10 0v4|r4,11,16,10,2',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
  sun: 'M12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4|c12,12,4',
  moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z',
  cloud: 'M18 10h-1.3A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
  eye: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z|c12,12,3',
  cherry: 'M7 17a3 3 0 1 0 0 .01M17 15a3 3 0 1 0 0 .01M7 14c1-6 4-9 10-10M17 12c-1-4-4-7-6-8',
  rebase: 'M6 3v12M18 9a3 3 0 1 0 0-.01M6 21a3 3 0 1 0 0-.01M15 9H9a3 3 0 0 0-3 3',
  warning: 'M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01',
  sparkle: 'M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z',
  github: 'M9 19c-5 1.5-5-2.5-7-3m14 6v-3.9a3.4 3.4 0 0 0-.9-2.6c3.1-.4 6.4-1.5 6.4-7A5.4 5.4 0 0 0 20 4.8 5 5 0 0 0 19.9 1S18.7.6 16 2.5a13.4 13.4 0 0 0-7 0C6.3.6 5.1 1 5.1 1A5 5 0 0 0 5 4.8a5.4 5.4 0 0 0-1.5 3.7c0 5.4 3.3 6.6 6.4 7A3.4 3.4 0 0 0 9 18.1V22',
  bitbucket: 'M3 4h18l-3 16H6zM9.5 15h5l1-6h-7z',
  rocket: 'M4.5 16.5c-1.5 1.3-2 5-2 5s3.7-.5 5-2c.7-.8.7-2.1-.1-2.9a2.2 2.2 0 0 0-2.9-.1zM12 15l-3-3a22 22 0 0 1 2-3.9A12.9 12.9 0 0 1 22 2c0 2.7-.8 7.5-6 11a22.4 22.4 0 0 1-4 2z',
  menu: 'M3 6h18M3 12h18M3 18h18',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
}

export function Icon({ name, size, className = '', style }: { name: string; size?: number; className?: string; style?: React.CSSProperties }) {
  const def = P[name] ?? P.commit
  const parts = def.split('|')
  return (
    <svg className={`ic ${className}`} viewBox="0 0 24 24" aria-hidden="true" style={{ ...(size ? { width: size, height: size } : {}), ...style }}>
      {parts.map((p, i) => {
        if (p.startsWith('c')) {
          const [cx, cy, r] = p.slice(1).split(',').map(Number)
          return <circle key={i} cx={cx} cy={cy} r={r} />
        }
        if (p.startsWith('r')) {
          const [x, y, w, h, rx] = p.slice(1).split(',').map(Number)
          return <rect key={i} x={x} y={y} width={w} height={h} rx={rx} />
        }
        return <path key={i} d={p} />
      })}
    </svg>
  )
}
