// Distribución del grafo de commits en carriles (lanes), al estilo GitKraken.
import type { Commit } from './types'

export interface GraphEdge {
  fromLane: number
  toLane: number
  color: number // índice de color
  kind: 'straight' | 'merge-in' | 'branch-out'
}

export interface GraphRow {
  commit: Commit
  lane: number
  color: number
  // Segmentos que pasan por la fila: de la mitad superior (entrada) y de la mitad inferior (salida)
  top: GraphEdge[]
  bottom: GraphEdge[]
  isMerge: boolean
}

export interface GraphLayout {
  rows: GraphRow[]
  maxLanes: number
}

export function layoutGraph(commits: Commit[]): GraphLayout {
  const known = new Set(commits.map((c) => c.sha))
  // lanes[i] = sha que el carril i espera ver a continuación (o null si está libre)
  let lanes: (string | null)[] = []
  let laneColors: number[] = []
  let nextColor = 0
  const rows: GraphRow[] = []
  let maxLanes = 1

  for (const commit of commits) {
    const topLanes = lanes.slice()
    const topColors = laneColors.slice()

    // carriles que esperaban este commit
    const incoming: number[] = []
    lanes.forEach((sha, i) => sha === commit.sha && incoming.push(i))

    let lane: number
    if (incoming.length) lane = incoming[0]
    else {
      lane = lanes.indexOf(null)
      if (lane === -1) lane = lanes.length
      lanes[lane] = commit.sha
      laneColors[lane] = nextColor++
    }
    const color = laneColors[lane]

    // segmentos de entrada (mitad superior)
    const top: GraphEdge[] = []
    topLanes.forEach((sha, i) => {
      if (sha === null) return
      if (sha === commit.sha) top.push({ fromLane: i, toLane: lane, color: topColors[i], kind: i === lane ? 'straight' : 'merge-in' })
      else top.push({ fromLane: i, toLane: i, color: topColors[i], kind: 'straight' })
    })

    // liberar carriles que convergen en este commit
    for (const i of incoming.slice(1)) lanes[i] = null

    // padres
    const parents = commit.parents.filter((p) => known.has(p))
    const bottom: GraphEdge[] = []
    if (parents.length === 0) {
      lanes[lane] = null
    } else {
      lanes[lane] = parents[0]
      for (const p of parents.slice(1)) {
        let pl = lanes.indexOf(p)
        if (pl === -1) {
          pl = lanes.indexOf(null)
          if (pl === -1) pl = lanes.length
          lanes[pl] = p
          laneColors[pl] = nextColor++
        }
        bottom.push({ fromLane: lane, toLane: pl, color: laneColors[pl], kind: 'branch-out' })
      }
    }
    lanes.forEach((sha, i) => {
      if (sha === null) return
      if (i === lane) bottom.push({ fromLane: lane, toLane: lane, color: laneColors[lane], kind: 'straight' })
      else if (!bottom.some((e) => e.toLane === i)) bottom.push({ fromLane: i, toLane: i, color: laneColors[i], kind: 'straight' })
    })

    // compactar carriles vacíos al final
    while (lanes.length && lanes[lanes.length - 1] === null) {
      lanes.pop()
      laneColors.pop()
    }
    maxLanes = Math.max(maxLanes, lanes.length, lane + 1, topLanes.length)
    rows.push({ commit, lane, color, top, bottom, isMerge: commit.parents.length > 1 })
  }
  lanes = []
  laneColors = []
  return { rows, maxLanes }
}

export const LANE_COLORS = ['#002A6D', '#FF5D2C', '#0669F5', '#0C9159', '#FF8259', '#C73970', '#D48806', '#71A5FF', '#63C098', '#9E2B59']
// En tema oscuro el azul marino del carril principal no se ve: se aclara.
export const laneColor = (i: number) => {
  const c = LANE_COLORS[i % LANE_COLORS.length]
  if (c === '#002A6D' && typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark') return '#8FB3FF'
  return c
}
