// Funciones puras de formato y de ajuste al ancho. Sin `$`, para poder probarlas.

export type Piece = {
  text: string
  color?: string
  bg?: string
  bold?: boolean
  dim?: boolean
}

export type Segment = {
  id: string
  /** Mayor = más importante: se descarta al final. */
  priority: number
  full: Piece[]
  /** Versión corta que se prueba antes de descartar el segmento. */
  compact?: Piece[]
  /** Versión mínima, último intento antes de descartar. */
  tiny?: Piece[]
  /** No se descarta nunca (sí se compacta). */
  keep?: boolean
}

export const SEP = ' │ '
export const SEP_TIGHT = ' '

/** Ancho en celdas: todos los glifos usados ocupan una celda. */
export const width = (s: string): number => [...s].length

export const piecesWidth = (pieces: readonly Piece[]): number =>
  pieces.reduce((n, p) => n + width(p.text), 0)

export const fmtTokens = (n: number): string => {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}M`
  if (n >= 1000) return `${Math.round(n / 1000)}k`
  return String(n)
}

/** Barra de slots `▰▰▰▱▱▱` de `cells` slots, como una batería. */
export const bar = (pct: number, cells: number): string => {
  const p = Math.max(0, Math.min(100, pct))
  const filled = Math.round((p / 100) * cells)
  return '▰'.repeat(filled) + '▱'.repeat(Math.max(0, cells - filled))
}

/** La barra en dos piezas: la parte llena con color y la vacía atenuada. */
export const barPieces = (pct: number, cells: number, color: string): Piece[] => {
  const b = bar(pct, cells)
  const filled = [...b].filter(ch => ch === '▰').length
  const out: Piece[] = []
  if (filled > 0) out.push({ text: b.slice(0, filled), color })
  if (filled < cells) out.push({ text: b.slice(filled), dim: true })
  return out
}

/** Color semáforo para un porcentaje usado. */
export const level = (pct: number): string =>
  pct >= 80 ? 'error' : pct >= 50 ? 'warning' : 'success'

/** Cuenta atrás compacta hasta `iso`: `3d4h`, `2h10m`, `45m`. */
export const countdown = (iso: string | undefined, now: number): string => {
  if (!iso) return ''
  const ms = Date.parse(iso) - now
  if (!Number.isFinite(ms)) return ''
  if (ms <= 0) return 'ya'
  const m = Math.floor(ms / 60_000)
  const d = Math.floor(m / 1440)
  const h = Math.floor((m % 1440) / 60)
  const mm = m % 60
  if (d > 0) return `${d}d${h}h`
  if (h > 0) return `${h}h${String(mm).padStart(2, '0')}m`
  return `${mm}m`
}

/** Duración compacta: `1h05m`, `12m`. */
export const duration = (ms: number): string => {
  const m = Math.max(0, Math.floor(ms / 60_000))
  const h = Math.floor(m / 60)
  return h > 0 ? `${h}h${String(m % 60).padStart(2, '0')}m` : `${m}m`
}

/** Lo que le queda a la caché: `42m`, `<1m`; vacío si venció o no hay. */
export const cacheLeft = (expiresAt: number | undefined, now: number): string => {
  const ms = (expiresAt ?? 0) - now
  if (expiresAt === undefined || ms <= 0) return ''
  return ms < 60_000 ? '<1m' : duration(ms)
}

export const clock = (now: number): string => {
  const d = new Date(now)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

const DAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']

/** Hora local a la que se reinicia: `16:40` si es hoy, `vie 09:00` si no. */
export const resetClock = (iso: string | undefined, now: number): string => {
  if (!iso) return ''
  const at = Date.parse(iso)
  if (!Number.isFinite(at)) return ''
  const d = new Date(at)
  const hm = clock(at)
  return d.toDateString() === new Date(now).toDateString() ? hm : `${DAYS[d.getDay()] ?? ''} ${hm}`
}

/** `claude-opus-5-5[1m]` → `Opus 5.5 1M`; alias o desconocido → tal cual. */
export const prettyModel = (id: string): string => {
  const s = id.trim()
  const big = /\[1m\]/i.test(s) ? ' 1M' : ''
  const m = /(opus|sonnet|haiku|fable|mythos)[-_ ]?(\d+)(?:[-_.](\d+))?/i.exec(s)
  if (m && m[1] && m[2]) {
    const name = m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase()
    return `${name} ${m[2]}${m[3] ? `.${m[3]}` : ''}${big}`
  }
  const alias = s.replace(/\[1m\]/i, '')
  if (alias === 'opusplan') return `Opus/Sonnet${big}`
  return (alias ? alias.charAt(0).toUpperCase() + alias.slice(1) : '?') + big
}

export const shortModel = (pretty: string): string => pretty.split(' ')[0] ?? pretty

export type Fitted = {
  /** La fila unida con separadores. */
  pieces: Piece[]
  width: number
  /** Los segmentos que quedaron, cada uno por separado, en orden. */
  groups: Piece[][]
  /** Ningún segmento se compactó ni se ocultó. */
  allFull: boolean
}

const join = (chosen: Piece[][], sep: string): Piece[] => {
  const out: Piece[] = []
  chosen.forEach((pieces, i) => {
    if (i > 0) out.push({ text: sep, dim: true })
    out.push(...pieces)
  })
  return out
}

/**
 * Ajusta los segmentos a `columns`: compacta y después descarta, siempre
 * empezando por el de menor prioridad; nunca corta un segmento a la mitad.
 * Mantiene el orden original de los segmentos.
 */
export const fitSegments = (
  segments: readonly Segment[], columns: number, allowTight = true, sepText = SEP,
): Fitted => {
  type Slot = { seg: Segment; variant: 0 | 1 | 2; dropped: boolean }
  const slots: Slot[] = segments.map(seg => ({ seg, variant: 0, dropped: false }))
  const variantOf = (s: Slot): Piece[] =>
    s.variant === 2 ? (s.seg.tiny ?? s.seg.compact ?? s.seg.full)
      : s.variant === 1 ? (s.seg.compact ?? s.seg.full)
      : s.seg.full

  const measure = (sep: string): number => {
    const live = slots.filter(s => !s.dropped)
    return live.reduce((n, s) => n + piecesWidth(variantOf(s)), 0) +
      Math.max(0, live.length - 1) * width(sep)
  }

  const byLow = [...slots].sort((a, b) => a.seg.priority - b.seg.priority)
  let sep = sepText

  const shrinkOnce = (): boolean => {
    // 1) compactar el de menor prioridad que aún pueda
    for (const target of [1, 2] as const) {
      for (const s of byLow) {
        if (s.dropped || s.variant >= target) continue
        const has = target === 1 ? s.seg.compact : s.seg.tiny
        if (!has) continue
        s.variant = target
        return true
      }
      // tras compactar todo a nivel 1 se pasa a separadores estrechos
      if (target === 1 && sep === sepText && allowTight) {
        sep = SEP_TIGHT
        return true
      }
    }
    // 2) descartar el de menor prioridad
    for (const s of byLow) {
      if (!s.dropped && !s.seg.keep) {
        s.dropped = true
        return true
      }
    }
    return false
  }

  // Orden: primero compactar los de baja prioridad, luego descartar los
  // de baja prioridad antes de compactar a "tiny" los importantes.
  const shrink = (): boolean => {
    for (const s of byLow) {
      if (!s.dropped && s.variant < 1 && s.seg.compact && s.seg.priority < 50) {
        s.variant = 1
        return true
      }
    }
    for (const s of byLow) {
      if (!s.dropped && !s.seg.keep && s.seg.priority < 30) {
        s.dropped = true
        return true
      }
    }
    return shrinkOnce()
  }

  while (measure(sep) > columns && shrink()) { /* sigue ajustando */ }

  let chosen = slots.filter(s => !s.dropped).map(variantOf)
  const allFull = slots.every(s => !s.dropped && s.variant === 0) && sep === sepText
  let pieces = join(chosen, sep)
  let total = piecesWidth(pieces)
  if (total > columns) {
    // último recurso: recortar el texto final (sólo con anchos ínfimos)
    const cut: Piece[] = []
    let left = Math.max(0, columns)
    for (const p of pieces) {
      if (left <= 0) break
      const chars = [...p.text]
      cut.push({ ...p, text: chars.slice(0, left).join('') })
      left -= Math.min(left, chars.length)
    }
    pieces = cut
    total = piecesWidth(pieces)
    chosen = [pieces]
  }
  return { pieces, width: total, groups: chosen, allFull }
}

// ---------- cuadrícula ----------

/** Una columna de la cuadrícula: una celda por fila, alineadas. */
export type Column = { id: string; priority: number; keep?: boolean; cells: Segment[] }

export type Grid = {
  /** Ancho interior de cada columna visible (sin el espacio de relleno). */
  widths: number[]
  /** `rows[r][c]`: las piezas de la celda. */
  rows: Piece[][][]
  /** Ningún contenido se compactó ni se ocultó. */
  allFull: boolean
}

/** Celdas de borde y relleno que ocupa una cuadrícula de `n` columnas. */
export const gridOverhead = (n: number, framed: boolean): number =>
  (framed ? n + 1 : Math.max(0, n - 1)) + 2 * n

/**
 * Ajusta las columnas a `total` celdas de ancho: compacta la celda que marca
 * el ancho de la columna menos importante, después oculta columnas, y reparte
 * lo que sobra para que la tabla ocupe todo el ancho.
 */
export const fitGrid = (columns: readonly Column[], total: number, framed: boolean, spread = true): Grid => {
  type Slot = { col: Column; variant: (0 | 1 | 2)[]; dropped: boolean }
  const slots: Slot[] = columns.map(col => ({ col, variant: col.cells.map(() => 0 as const), dropped: false }))
  const pick = (seg: Segment, v: 0 | 1 | 2): Piece[] =>
    v === 2 ? (seg.tiny ?? seg.compact ?? seg.full) : v === 1 ? (seg.compact ?? seg.full) : seg.full
  const cellW = (s: Slot, r: number): number => {
    const seg = s.col.cells[r]
    return seg ? piecesWidth(pick(seg, s.variant[r] ?? 0)) : 0
  }
  const colW = (s: Slot): number => Math.max(0, ...s.col.cells.map((_, r) => cellW(s, r)))
  const live = () => slots.filter(s => !s.dropped)
  const used = () => live().reduce((n, s) => n + colW(s), 0) + gridOverhead(live().length, framed)
  const byLow = [...slots].sort((a, b) => a.col.priority - b.col.priority)

  const shrink = (): boolean => {
    for (const target of [1, 2] as const) {
      for (const s of byLow) {
        if (s.dropped) continue
        const w = colW(s)
        for (let r = 0; r < s.col.cells.length; r++) {
          const seg = s.col.cells[r]
          if (!seg || cellW(s, r) !== w || (s.variant[r] ?? 0) >= target) continue
          const has = target === 1 ? seg.compact : seg.tiny
          if (!has || piecesWidth(pick(seg, target)) >= w) continue
          s.variant[r] = target
          return true
        }
      }
    }
    for (const s of byLow) {
      if (!s.dropped && !s.col.keep) {
        s.dropped = true
        return true
      }
    }
    return false
  }

  while (used() > total && shrink()) { /* sigue ajustando */ }

  const shown = live()
  const widths = shown.map(colW)
  const slack = spread ? Math.max(0, total - used()) : 0
  const each = shown.length ? Math.floor(slack / shown.length) : 0
  const extra = shown.length ? slack - each * shown.length : 0
  for (let c = 0; c < widths.length; c++) {
    widths[c] = (widths[c] ?? 0) + each + (c >= widths.length - extra ? 1 : 0)
  }
  const nRows = Math.max(0, ...columns.map(c => c.cells.length))
  const rows: Piece[][][] = []
  for (let r = 0; r < nRows; r++) {
    rows.push(shown.map(s => {
      const seg = s.col.cells[r]
      return seg ? pick(seg, s.variant[r] ?? 0) : []
    }))
  }
  const allFull = slots.every(s => !s.dropped && s.variant.every(v => v === 0))
  return { widths, rows, allFull }
}

/** Línea horizontal de la cuadrícula: `top` ╭┬╮, `mid` ├┼┤, `bottom` ╰┴╯. */
export const gridLine = (kind: 'top' | 'mid' | 'bottom', widths: readonly number[]): string => {
  const [l, m, r] = kind === 'top' ? ['╭', '┬', '╮'] : kind === 'mid' ? ['├', '┼', '┤'] : ['╰', '┴', '╯']
  return l + widths.map(w => '─'.repeat(w + 2)).join(m) + r
}

// ---------- color de la sesión ----------

/** Los que acepta `/color`. */
export const COLORS = ['red', 'blue', 'green', 'yellow', 'purple', 'orange', 'pink', 'cyan']
const RESETS = ['default', 'reset', 'none', 'gray', 'grey']

/** El color que deja `/color <args>`; undefined si no lo acepta. */
export const parseColor = (args: string): string | undefined => {
  const name = args.trim().toLowerCase()
  if (RESETS.includes(name)) return 'default'
  return COLORS.includes(name) ? name : undefined
}

/** Clave del tema con la que Claude Code pinta ese color de sesión. */
export const gridColor = (name: string): string =>
  name === 'default' ? 'promptBorder' : `${name}_FOR_SUBAGENTS_ONLY`

// ---------- git y recortes ----------

/** `5 files changed, 124 insertions(+), 37 deletions(-)` → cifras. */
export const parseShortstat = (out: string): { files: number; add: number; del: number } | undefined => {
  const files = /(\d+) files? changed/.exec(out)
  if (!files) return undefined
  const add = /(\d+) insertions?\(\+\)/.exec(out)
  const del = /(\d+) deletions?\(-\)/.exec(out)
  return { files: Number(files[1]), add: Number(add?.[1] ?? 0), del: Number(del?.[1] ?? 0) }
}

/** Recorta las piezas a `max` celdas, con `…` si cortó algo. */
export const clip = (pieces: readonly Piece[], max: number): Piece[] => {
  if (piecesWidth(pieces) <= max) return [...pieces]
  const out: Piece[] = []
  let left = Math.max(0, max - 1)
  for (const p of pieces) {
    if (left <= 0) break
    const chars = [...p.text]
    out.push({ ...p, text: chars.slice(0, left).join('') })
    left -= Math.min(left, chars.length)
  }
  out.push({ text: '…', dim: true })
  return out
}
