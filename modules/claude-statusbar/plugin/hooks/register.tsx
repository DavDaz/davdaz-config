import { atom, read, update } from 'claude-code'
import type { EngineInterface as Engine, Register } from 'claude-code'

import type { Cache, Info, Usage } from '../types'
import {
  barPieces, cacheLeft, clip, clock, COLORS, countdown, duration, fitGrid, fitSegments, fmtTokens, gridColor, gridLine, level,
  parseColor, parseShortstat, piecesWidth, prettyModel, resetClock, SEP, shortModel,
} from './layout'
import type { Column, Fitted, Grid, Piece, Segment } from './layout'

const now = atom({ plugin: 'statusbar', key: 'now' } as const, 0)
const usage = atom({ plugin: 'statusbar', key: 'usage' } as const, { ctxWindow: 200_000 } as Usage, {
  shape: 'usage-3',
})
const info = atom(
  { plugin: 'statusbar', key: 'info' } as const,
  { model: '', folder: '', branch: '', subagents: 0, effort: '', style: '', agents: [] } as Info,
  { shape: 'info-5' },
)
const tools = atom({ plugin: 'statusbar', key: 'tools' } as const, 0)
const warned = atom({ plugin: 'statusbar', key: 'warned' } as const, [] as string[], {
  shape: 'warned-1',
})

/** Color de sesión mientras no se haya elegido otro con `/color`. */
const DEFAULT_COLOR = 'purple'
const color = atom({ plugin: 'statusbar', key: 'color' } as const, DEFAULT_COLOR)
/** `$.state` sobrevive a una recarga del mod: evita repetir `/color` en ella. */
const colorApplied = atom({ plugin: 'statusbar', key: 'colorApplied' } as const, false)

/** Marca las piezas que se pintan con el color de sesión al dibujar. */
const GRID = 'session-color'

// ---------- lecturas ----------

const setInfo = async ($: Engine, patch: Partial<Info>) => {
  const cur = await read($, info)
  const changed = (Object.keys(patch) as (keyof Info)[]).some(
    k => JSON.stringify(cur[k]) !== JSON.stringify(patch[k]),
  )
  if (changed) await update($, info, v => ({ ...v, ...patch }))
}

const readUsage = (u: {
  context: { percent?: number; tokens?: number; window: number }
  rateLimits: readonly { kind: string; percentUsed: number; resetsAt?: string }[]
  cost?: { usd: number }
  promptCache?: Cache
  startedAt?: number
}): Partial<Usage> => {
  const five = u.rateLimits.find(r => r.kind === 'five_hour')
  const seven = u.rateLimits.find(r => r.kind === 'seven_day')
  const pc = u.promptCache
  const out: Partial<Usage> = {
    ctxPct: u.context.percent,
    ctxTokens: u.context.tokens,
    ctxWindow: u.context.window,
    costUsd: u.cost?.usd,
    cache: pc && { isWarm: pc.isWarm, expiresAt: pc.expiresAt, ttl: pc.ttl, recacheTokens: pc.recacheTokens },
  }
  if (five) out.fiveHour = { pct: five.percentUsed, resetsAt: five.resetsAt }
  if (seven) out.sevenDay = { pct: seven.percentUsed, resetsAt: seven.resetsAt }
  if (u.startedAt !== undefined) out.startedAt = u.startedAt
  return out
}

const refreshUsage = async ($: Engine) => {
  try {
    const u = await $.session.usage()
    const patch = readUsage(u)
    await update($, usage, v => ({ ...v, ...patch }))
  } catch { /* sin datos todavía */ }
}

const refreshInfo = async ($: Engine) => {
  // El modelo se guarda ya: si esperase a git, pisaría un cambio hecho entretanto.
  try { await setInfo($, { model: await $.session.model() }) } catch { /* */ }
  const patch: Partial<Info> = {}
  try {
    const style = await $.settings.read({ key: 'outputStyle' })
    patch.style = typeof style === 'string' && style !== 'default' ? style : ''
  } catch { /* */ }
  try {
    const cwd: string = await $.session.cwd()
    patch.folder = cwd.split('/').filter(Boolean).pop() ?? '/'
    const b = await $.process.run(['git', 'branch', '--show-current'], { cwd, timeoutMs: 1500 })
    patch.branch = b.exitCode === 0 ? b.stdout.trim() : ''
    if (b.exitCode === 0) {
      const d = await $.process.run(['git', 'diff', '--shortstat', 'HEAD'], { cwd, timeoutMs: 1500 })
      patch.diff = d.exitCode === 0 ? parseShortstat(d.stdout) : undefined
    } else {
      patch.diff = undefined
    }
  } catch {
    patch.branch = ''
    patch.diff = undefined
  }
  try {
    const list = await $.agent.list()
    const running = list.filter(a => a.taskStatus === 'running')
    patch.subagents = running.length
    patch.agents = running.slice(0, 6).map(a => ({ name: a.type || a.label, startedAt: a.startTime }))
  } catch { /* */ }
  await setInfo($, patch)
}

const refreshAll = async ($: Engine) => {
  await Promise.all([refreshUsage($), refreshInfo($)])
  await update($, now, () => Date.now())
}

/** El modelo al que se cambia (p. ej. opusplan al entrar o salir del modo plan). */
function fromSwitch($: Engine, e: { to_model?: string }) {
  if (e.to_model) void setInfo($, { model: e.to_model }).catch(() => {})
}

/** Esfuerzo según la entrada de un hook clásico. */
async function fromClassic($: Engine, e: { effort?: { level?: string } }) {
  const eff = e.effort?.level
  if (typeof eff === 'string') await setInfo($, { effort: eff })
}

/** Lo que `/effort` deja escrito al terminar, también desde su selector. */
const EFFORT_SET = /^<local-command-stdout>Set effort level to (low|medium|high|xhigh|max)\b/

/** Repone el último color elegido, que Claude Code olvida en cada sesión nueva. */
const restoreColor = async ($: Engine) => {
  const saved = await $.store.get('color')
  const name = (typeof saved === 'string' ? parseColor(saved) : undefined) ?? DEFAULT_COLOR
  await update($, color, () => name)
  if (name !== 'default') await $.command.run({ command: 'color', args: name })
}

const restoreAtStart = async ($: Engine) => {
  if (await read($, colorApplied)) return
  await update($, colorApplied, () => true)
  await restoreColor($)
}

// ---------- avisos flotantes ----------

const LIMIT_THRESHOLDS = [95, 80]
const CTX_THRESHOLDS = [85]

/** Avisa una vez por umbral y por ventana; el contexto se rearma al bajar. */
async function checkWarnings($: Engine, u: Usage, t: number) {
  const seen = await read($, warned)
  let next = [...seen]
  const texts: string[] = []

  const check = (kind: string, pct: number | undefined, reset: string | undefined, thrs: number[], say: (p: number) => string) => {
    if (pct === undefined) return
    const hit = thrs.find(x => pct >= x)
    if (hit === undefined) return
    const key = (x: number) => `${kind}:${reset ?? ''}:${x}`
    if (next.includes(key(hit))) return
    for (const x of thrs) if (x <= hit) next.push(key(x))
    texts.push(say(Math.round(pct)))
  }

  if ((u.ctxPct ?? 100) < 70) next = next.filter(k => !k.startsWith('ctx:'))
  const at5 = resetClock(u.fiveHour?.resetsAt, t)
  const at7 = resetClock(u.sevenDay?.resetsAt, t)
  check('5h', u.fiveHour?.pct, u.fiveHour?.resetsAt, LIMIT_THRESHOLDS,
    p => `⚠ 5H al ${p}%${at5 ? ` — se reinicia a las ${at5}` : ''}`)
  check('7d', u.sevenDay?.pct, u.sevenDay?.resetsAt, LIMIT_THRESHOLDS,
    p => `⚠ 7D al ${p}%${at7 ? ` — se reinicia ${at7}` : ''}`)
  check('ctx', u.ctxPct, undefined, CTX_THRESHOLDS,
    p => `⚠ contexto al ${p}% — considera /compact`)

  next = next.slice(-40)
  if (next.length !== seen.length || next.some((k, i) => k !== seen[i])) {
    await update($, warned, () => next)
  }
  for (const text of texts) $.ui.toast(text)
}

// ---------- segmentos ----------

const dim = (text: string): Piece => ({ text, dim: true })
const chip = (text: string, bg: string): Piece => ({ text: ` ${text} `, bg, color: 'inverseText', bold: true })

const limitSeg = (
  id: string, label: string, bg: string, priority: number,
  lim: { pct: number; resetsAt?: string } | undefined, t: number, slots: number,
): Segment => {
  if (!lim) {
    return { id, priority, full: [chip(label, bg), dim(' sin datos aún')], compact: [chip(label, bg), dim(' —')] }
  }
  const pct = Math.round(lim.pct)
  const c = level(lim.pct)
  const at = resetClock(lim.resetsAt, t)
  const left = countdown(lim.resetsAt, t)
  const pctPiece: Piece = { text: ` ${pct}%`, color: c, bold: true }
  const atPieces: Piece[] = at ? [{ text: ' ⟳ ', color: GRID }, { text: at, bold: true }] : []
  const leftPieces: Piece[] = left ? [dim(` (${left})`)] : []
  return {
    id,
    priority,
    full: [chip(label, bg), { text: ' ' }, ...barPieces(lim.pct, slots, c), pctPiece, ...atPieces, ...leftPieces],
    compact: [chip(label, bg), { text: ' ' }, ...barPieces(lim.pct, slots, c), pctPiece, ...atPieces],
    tiny: [chip(label, bg), pctPiece, ...atPieces],
  }
}

/** La caché del prompt: cuánto le queda o, si venció, lo que cuesta rehacerla. */
const cacheSeg = (c: Cache, hit: number | undefined, t: number): Segment => {
  const left = c.isWarm ? cacheLeft(c.expiresAt, t) : ''
  const label = chip('CACHÉ', 'autoAccept')
  if (left) {
    // Aviso cuando queda menos de una quinta parte de su vida.
    const isLow = (c.expiresAt ?? 0) - t < (c.ttl === '1h' ? 12 : 1) * 60_000
    const color = isLow ? 'warning' : 'success'
    // Al revés que en los límites: aquí un porcentaje alto es bueno.
    const pct: Piece[] = hit === undefined ? []
      : [{ text: ` ${hit}%`, color: hit >= 80 ? 'success' : hit >= 50 ? 'warning' : 'error', bold: true }]
    return { id: 'cache', priority: 30, full: [label, ...pct, { text: ' ●', color }, { text: ` ${left}`, color, bold: true }] }
  }
  const cold: Piece[] = [label, dim(' ○'), dim(' frío')]
  return {
    id: 'cache', priority: 30,
    full: c.recacheTokens ? [...cold, dim(` · ${fmtTokens(c.recacheTokens)}`)] : cold,
    compact: cold,
  }
}

const DOT = ' · '

/** Línea de arriba, minimalista: izquierda quién/dónde, derecha cuándo/estado. */
const topLine = (i: Info, u: Usage, t: number, isWorking: boolean, cols: number) => {
  const model = prettyModel(i.model || '?')
  const modelSeg: Segment = {
    id: 'model', priority: 100, keep: true,
    full: [{ text: `◆ ${model}`, color: 'claude', bold: true }, ...(i.effort ? [dim(` ${i.effort}`)] : [])],
    compact: [{ text: `◆ ${model}`, color: 'claude', bold: true }],
    tiny: [{ text: `◆ ${shortModel(model)}`, color: 'claude', bold: true }],
  }
  const styleSegs: Segment[] = i.style ? [{ id: 'style', priority: 20, full: [dim(`✎ ${i.style}`)] }] : []
  const d = i.diff
  const diffFull: Piece[] = d
    ? [{ text: ' ' }, { text: `+${d.add}`, color: 'success' }, { text: ` −${d.del}`, color: 'error' }, dim(` ${d.files}a`)]
    : []
  const diffCompact: Piece[] = d ? [{ text: ' ' }, { text: `+${d.add}`, color: 'success' }, { text: ` −${d.del}`, color: 'error' }] : []
  const branch: Piece[] = i.branch ? [dim(' ⎇ '), { text: i.branch, color: 'success' }] : []
  const folderSeg: Segment = {
    id: 'folder', priority: 80,
    full: [dim('▸ '), { text: i.folder, bold: true }, ...branch, ...diffFull],
    compact: [dim('▸ '), { text: i.folder, bold: true }, ...branch, ...diffCompact],
    tiny: [dim('▸ '), { text: i.folder, bold: true }],
  }
  const state: Piece = isWorking ? { text: '●', color: 'warning', bold: true } : { text: '○', color: 'success' }
  const dur = u.startedAt ? duration(t - u.startedAt) : ''
  const rightFull: Piece[] = [dim('◷ '), { text: clock(t), bold: true }, ...(dur ? [dim(` · ${dur}`)] : []), { text: '  ' }, state]
  const rightSmall: Piece[] = [{ text: clock(t), bold: true }, { text: ' ' }, state]

  const right = piecesWidth(rightFull) + 4 + piecesWidth([...modelSeg.tiny!]) <= cols ? rightFull : rightSmall
  const left = fitSegments([modelSeg, ...styleSegs, folderSeg], Math.max(8, cols - piecesWidth(right) - 2), false, DOT)
  return { left: left.pieces, right }
}

/** Fila de abajo: los medidores. */
const bottomColumns = (u: Usage, t: number, slots: number): Column[] => {
  const ctxPct = u.ctxPct
  const ctxSeg: Segment = ctxPct === undefined
    ? {
      id: 'ctx', priority: 90, keep: true,
      full: [chip('CTX', 'autoAccept'), { text: ' ' }, ...barPieces(0, slots, 'success'), dim(` — de ${fmtTokens(u.ctxWindow)}`)],
      compact: [chip('CTX', 'autoAccept'), dim(` — de ${fmtTokens(u.ctxWindow)}`)],
      tiny: [chip('CTX', 'autoAccept'), dim(' —')],
    }
    : {
      id: 'ctx', priority: 90, keep: true,
      full: [
        chip('CTX', 'autoAccept'), { text: ' ' }, ...barPieces(ctxPct, slots, level(ctxPct)),
        { text: ` ${ctxPct}%`, color: level(ctxPct), bold: true },
        dim(` ${fmtTokens(u.ctxTokens ?? 0)}/${fmtTokens(u.ctxWindow)}`),
      ],
      compact: [chip('CTX', 'autoAccept'), { text: ' ' }, ...barPieces(ctxPct, slots, level(ctxPct)), { text: ` ${ctxPct}%`, color: level(ctxPct), bold: true }],
      tiny: [chip('CTX', 'autoAccept'), { text: ` ${ctxPct}%`, color: level(ctxPct), bold: true }],
    }
  const cols: Column[] = [
    { id: 'ctx', priority: 100, keep: true, cells: [ctxSeg] },
    { id: '5h', priority: 85, cells: [limitSeg('5h', '5H', 'autoAccept', 85, u.fiveHour, t, Math.max(4, slots - 2))] },
    { id: '7d', priority: 80, cells: [limitSeg('7d', '7D', 'autoAccept', 80, u.sevenDay, t, Math.max(4, slots - 2))] },
  ]
  if (u.cache) cols.push({ id: 'cache', priority: 30, cells: [cacheSeg(u.cache, u.cacheHit, t)] })
  if (u.costUsd !== undefined && u.costUsd > 0) {
    const c = `~$${u.costUsd.toFixed(2)}`
    cols.push({
      id: 'cost', priority: 20,
      cells: [{ id: 'cost', priority: 20, full: [dim('coste '), { text: c, color: 'success' }], compact: [{ text: c, color: 'success' }] }],
    })
  }
  return cols
}

/** Caja compacta (ancho natural): el mayor nº de slots (8→4) con el que todo cabe entero. */
const fitRow = (build: (slots: number) => Column[], total: number): Grid => {
  for (let slots = 8; slots >= 4; slots -= 2) {
    const g = fitGrid(build(slots), total, true, false)
    if (g.allFull) return g
  }
  return fitGrid(build(4), total, true, false)
}

/** Para ventanas muy estrechas: una sola línea de segmentos con `│` del color de sesión. */
const flatRow = (columns: Column[], total: number): Fitted =>
  fitSegments(
    columns.flatMap(c => c.cells.slice(0, 1).map(s => ({ ...s, priority: c.priority, keep: c.keep }))),
    total,
    false,
  )

const NARROW = 64

/** Última relectura del modelo, para no pedirlo más de una vez por segundo. */
let lastModelRead = 0

const WORDS: Record<string, string> = {
  requesting: 'Consultando',
  thinking: 'Pensando',
  responding: 'Escribiendo',
  'tool-use': 'Ejecutando',
  'tool-input': 'Preparando herramienta',
}

// ---------- registro ----------

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const r = await next(e)
    void refreshAll($).catch(() => {})
    $.clock.every(15_000, () => refreshAll($))
    // Sin await: el motor rechaza un comando que el arranque esté esperando.
    if (e.isInteractive) void restoreAtStart($).catch(() => {})
    return r
  })

  // Recuerda el color elegido. El motor no entrega el texto de `/color`, así que
  // sin argumento (uno al azar) lo elige el mod, para saber cuál quedó.
  on('command.run', { command: 'color' }, async ($, e, next) => {
    let args = e.args
    if (!args.trim()) {
      const cur = await read($, color)
      const others = COLORS.filter(c => c !== cur)
      args = others[Math.floor(Math.random() * others.length)] ?? DEFAULT_COLOR
    }
    const r = await next({ ...e, args })
    const name = parseColor(args)
    if (name) {
      await update($, color, () => name)
      await $.store.set('color', name)
    }
    return r
  })

  // `/clear` abre una sesión nueva, sin color y sin pasar por `session.start`.
  on('command.run', { command: 'clear' }, async ($, e, next) => {
    const r = await next(e)
    void restoreColor($).catch(() => {})
    return r
  })

  on('session.measure', async ($, e, next) => {
    const patch = readUsage({ context: e.context, rateLimits: e.rateLimits, cost: e.cost, promptCache: e.promptCache })
    await update($, usage, v => ({ ...v, ...patch }))
    void read($, usage).then(u => checkWarnings($, u, Date.now())).catch(() => {})
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const r = await next(e)
    void refreshAll($).catch(() => {})
    return r
  })

  on('prompt.submit', ($, e, next) => {
    void update($, tools, () => 0).catch(() => {})
    void refreshInfo($).catch(() => {})
    return next(e)
  })

  on('tool.call', ($, e, next) => {
    void update($, tools, n => n + 1).catch(() => {})
    return next(e)
  })

  // El modelo y el esfuerzo que el motor resuelve en cada petición.
  on('turn.step', async function* ($, e, next) {
    const patch: Partial<Info> = { model: e.model }
    if (typeof e.effort === 'string') patch.effort = e.effort
    void setInfo($, patch).catch(() => {})
    const r = yield* next(e)
    // Sólo la conversación principal: cada subagente tiene su propia caché.
    if (!e.agentId && r.usage) {
      const { input_tokens, cache_read_input_tokens: hits, cache_creation_input_tokens } = r.usage
      const total = input_tokens + hits + cache_creation_input_tokens
      if (total > 0) {
        const cacheHit = Math.floor((hits / total) * 100)
        void update($, usage, v => ({ ...v, cacheHit })).catch(() => {})
      }
    }
    return r
  })

  // Cambios de modelo (p. ej. opusplan al entrar o salir del modo plan).
  on('classic.PreModelSwitch', ($, e, next) => { fromSwitch($, e); return next(e) })
  on('classic.PostModelSwitch', ($, e, next) => { fromSwitch($, e); return next(e) })

  // El esfuerzo llega en la entrada de los hooks clásicos.
  on('classic.UserPromptSubmit', ($, e, next) => { void fromClassic($, e).catch(() => {}); return next(e) })
  on('classic.PostToolUse', ($, e, next) => { void fromClassic($, e).catch(() => {}); return next(e) })
  on('classic.Stop', ($, e, next) => { void fromClassic($, e).catch(() => {}); return next(e) })

  // `/effort` no lanza ningún evento propio y `command.run` no entrega su texto:
  // el nivel elegido sólo se lee en la fila que deja en la conversación.
  on('session.append', { door: 'command' }, ($, e, next) => {
    if (!e.agentId) {
      for (const b of e.message.content) {
        const level = b.type === 'text' ? EFFORT_SET.exec(String(b.text))?.[1] : undefined
        if (level) void setInfo($, { effort: level }).catch(() => {})
      }
    }
    return next(e)
  })

  // La línea animada, en español y con el número de herramientas del turno.
  on('ui.render', { component: 'Spinner' }, async ($, e, next) => {
    const p = e.props as { word?: string; message?: string | null; suffix?: string; mode?: string }
    if (typeof p.word !== 'string') return next(e)
    const n = await read($, tools)
    const word = p.message ? p.word : (WORDS[p.mode ?? ''] ?? p.word)
    const suffix = n > 0 ? `… · ${n} herramienta${n === 1 ? '' : 's'}` : p.suffix
    return next({ ...e, props: { ...e.props, word, suffix } } as typeof e)
  })

  // Encima del input: una línea minimalista; filas extra sólo cuando hay algo.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const { Box, Button, Text } = $.ui.resolve(e)

    // Relee el modelo (máx. 1 vez por segundo) para captar el cambio de modo.
    const stamp = Date.now()
    if (stamp - lastModelRead > 1000) {
      lastModelRead = stamp
      void $.session.model().then(m => setInfo($, { model: m })).catch(() => {})
    }

    const [i, u, t0] = await Promise.all([read($, info), read($, usage), read($, now)])
    const t = t0 || stamp
    const cols = Math.max(20, e.props.bodyColumns - 1)
    const maxRows = e.props.maxRows

    const piece = (p: Piece) => (
      <Text color={p.color as any} bold={p.bold} dimColor={p.dim} wrap="truncate">{p.text}</Text>
    )
    const line = (left: Piece[], right: Piece[]) => (
      <Box flexDirection="row" width={cols} justifyContent="space-between">
        <Box flexDirection="row">{left.map(piece)}</Box>
        <Box flexDirection="row">{right.map(piece)}</Box>
      </Box>
    )

    const top = topLine(i, u, t, e.props.isWorking, cols)
    const rows: JSX.Element[] = [line(top.left, top.right)]

    if (i.agents.length > 0 && maxRows >= rows.length + 1) {
      const shown = i.agents.slice(0, 3)
      const left: Piece[] = [{ text: `⚡ ${i.subagents} `, color: 'warning', bold: true }, dim('· ')]
      shown.forEach((a, k) => {
        if (k > 0) left.push(dim(' · '))
        left.push({ text: a.name, color: 'suggestion' }, dim(` ${duration(t - a.startedAt)}`))
      })
      if (i.subagents > shown.length) left.push(dim(` +${i.subagents - shown.length}`))
      rows.push(line(clip(left, cols), []))
    }

    const pct = u.ctxPct
    if (pct !== undefined && pct >= 80 && maxRows >= rows.length + 1) {
      const color = pct >= 90 ? 'error' : 'warning'
      const left: Piece[] = [
        { text: '⚠ ', color, bold: true },
        { text: `contexto al ${pct}%`, color, bold: true },
      ]
      rows.push(
        <Box flexDirection="row" width={cols} justifyContent="space-between">
          <Box flexDirection="row">{left.map(piece)}</Box>
          <Button key="compact" label="Compactar" onPress={() => { void $.session.compact() }} />
        </Box>,
      )
    }

    return <Box flexDirection="column">{rows}</Box>
  })

  // Debajo del input: los medidores en una caja cerrada y compacta.
  on('ui.render', { component: 'StatusLine' }, async ($, e, next) => {
    const { Box, Text } = $.ui.resolve(e)
    const { columns, maxRows } = e.props
    if (maxRows < 1) return next(e)

    const [u, t0, name] = await Promise.all([read($, usage), read($, now), read($, color)])
    const t = t0 || Date.now()
    const grid = gridColor(name)
    const cols = Math.max(20, columns - 1)

    // Si alguna vez hay también un `statusLine` por comando, se dibuja debajo.
    const beneath = e.props.text ? await next(e) : null

    const piece = (p: Piece) => (
      <Text
        color={(p.text === SEP || p.color === GRID ? grid : p.color) as any}
        backgroundColor={p.bg as any}
        bold={p.bold}
        dimColor={p.text === SEP ? false : p.dim}
        wrap="truncate"
      >
        {p.text}
      </Text>
    )
    const v = <Text color={grid as any}>│</Text>
    const hline = (kind: 'top' | 'bottom', widths: number[]) => (
      <Box flexDirection="row"><Text color={grid as any} wrap="truncate">{gridLine(kind, widths)}</Text></Box>
    )

    let body: JSX.Element[]
    if (cols < NARROW) {
      const f = flatRow(bottomColumns(u, t, 4), cols)
      body = [<Box flexDirection="row">{f.pieces.map(piece)}</Box>]
    } else {
      const g = fitRow(n => bottomColumns(u, t, n), cols)
      const cells = g.rows[0] ?? []
      const row = (
        <Box flexDirection="row">
          {v}
          {cells.map((cell, c) => (
            <Box flexDirection="row">
              {c > 0 ? v : null}
              <Text> </Text>
              {cell.map(piece)}
              <Text>{' '.repeat(Math.max(0, (g.widths[c] ?? 0) - piecesWidth(cell)) + 1)}</Text>
            </Box>
          ))}
          {v}
        </Box>
      )
      body = maxRows >= 3 ? [hline('top', g.widths), row, hline('bottom', g.widths)] : [row]
    }

    return (
      <Box flexDirection="column">
        {body}
        {beneath}
      </Box>
    )
  })
}
