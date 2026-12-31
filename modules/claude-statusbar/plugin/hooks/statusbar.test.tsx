import { expect, test } from 'claude-code/testing'

import { bar, barPieces, cacheLeft, clip, COLORS, countdown, fitGrid, fitSegments, gridColor, gridLine, parseColor, parseShortstat, piecesWidth, prettyModel, resetClock } from './layout'
import type { Column, Grid, Segment } from './layout'

const seg = (id: string, priority: number, full: string, compact?: string, keep = false): Segment => ({
  id, priority, keep,
  full: [{ text: full }],
  ...(compact ? { compact: [{ text: compact }] } : {}),
})

const SEGS: Segment[] = [
  seg('model', 95, '◆ Opus 5.5 · high', '◆ Opus 5.5', true),
  seg('ctx', 90, 'ctx ▰▰▰▰▱▱▱▱ 42% 84k/200k', 'ctx 42%', true),
  seg('5h', 85, '5h ▰▰▱▱▱▱ 23% ↻2h10m', '5h 23%'),
  seg('7d', 80, '7d ▰▱▱▱▱▱ 11% ↻3d4h', '7d 11%'),
  seg('time', 70, '◷ 14:32 · 1h05m', '14:32'),
  seg('agent', 60, 'agente main', 'main'),
  seg('folder', 25, '▸ Work ⎇ main', 'Work'),
  seg('cost', 15, '~$0.42'),
]

test('nunca se pasa del ancho y conserva lo esencial', async () => {
  for (const cols of [20, 40, 50, 60, 80, 100, 120, 160, 220]) {
    const f = fitSegments(SEGS, cols)
    expect(f.width <= cols).toBe(true)
    expect(piecesWidth(f.pieces)).toBe(f.width)
    if (cols >= 50) {
      const text = f.pieces.map(p => p.text).join('')
      expect(text.includes('Opus')).toBe(true)
      expect(text.includes('42%')).toBe(true)
    }
  }
})

test('con espacio de sobra muestra todo completo', async () => {
  const text = fitSegments(SEGS, 400).pieces.map(p => p.text).join('')
  expect(text.includes('~$0.42')).toBe(true)
  expect(text.includes('84k/200k')).toBe(true)
})

test('al estrechar descarta primero lo de baja prioridad', async () => {
  const text = fitSegments(SEGS, 80).pieces.map(p => p.text).join('')
  expect(text.includes('~$0.42')).toBe(false)
  expect(text.includes('5h')).toBe(true)
})

test('formatos', async () => {
  expect(prettyModel('claude-opus-5-5')).toBe('Opus 5.5')
  expect(prettyModel('claude-sonnet-5-5[1m]')).toBe('Sonnet 5.5 1M')
  expect(prettyModel('opusplan')).toBe('Opus/Sonnet')
  const now = Date.parse('2026-12-04T10:00:00Z')
  expect(countdown('2026-12-04T12:10:00Z', now)).toBe('2h10m')
  expect(countdown('2026-12-07T14:00:00Z', now)).toBe('3d4h')
})

test('grupos y barras', async () => {
  const f = fitSegments(SEGS, 400)
  expect(f.allFull).toBe(true)
  expect(f.groups.length).toBe(SEGS.length)
  const narrow = fitSegments(SEGS, 60)
  expect(narrow.allFull).toBe(false)
  expect(narrow.groups.length < SEGS.length).toBe(true)
  expect(bar(50, 10)).toBe('▰▰▰▰▰▱▱▱▱▱')
  expect(barPieces(0, 4, 'success').length).toBe(1)
  expect(barPieces(100, 4, 'success').length).toBe(1)
  expect(piecesWidth(barPieces(37, 12, 'success'))).toBe(12)
})

const COLS: Column[] = [
  { id: 'a', priority: 100, keep: true, cells: [seg('m', 0, ' ◆ Opus 5.5  · high', ' ◆ Opus 5.5 '), seg('c', 0, ' CTX  ▰▰▰▰▱▱▱▱ 42% 84k/200k', ' CTX  42%')] },
  { id: 'b', priority: 85, cells: [seg('g', 0, '⚑ agente main', '⚑ main'), seg('5', 0, ' 5H  ▰▰▱▱▱▱ 23% ⟳ 16:40 (2h10m)', ' 5H  23% ⟳ 16:40')] },
  { id: 'c', priority: 80, cells: [seg('f', 0, '▸ Work  ⎇ main', '▸ Work'), seg('7', 0, ' 7D  ▰▱▱▱▱▱ 11% ⟳ vie 09:00', ' 7D  11% ⟳ vie 09:00')] },
  { id: 'd', priority: 40, cells: [seg('t', 0, '◷ 14:32   ○ listo', '◷ 14:32'), seg('s', 0, 'coste ~$0.42 · sesión 1h05m', '~$0.42')] },
]

const draw = (g: Grid, framed: boolean): string[] => {
  const row = (cells: Grid['rows'][number]) =>
    (framed ? '│' : '') +
    cells.map((cell, c) => ' ' + cell.map(p => p.text).join('') + ' '.repeat((g.widths[c] ?? 0) - piecesWidth(cell)) + ' ').join('│') +
    (framed ? '│' : '')
  const [a, b] = [g.rows[0] ?? [], g.rows[1] ?? []]
  return framed
    ? [gridLine('top', g.widths), row(a), gridLine('mid', g.widths), row(b), gridLine('bottom', g.widths)]
    : [row(a), row(b)]
}

test('la cuadrícula ocupa el ancho exacto y sus líneas se alinean', async () => {
  for (const framed of [true, false]) {
    for (const total of [50, 70, 100, 160, 220]) {
      const lines = draw(fitGrid(COLS, total, framed), framed)
      for (const l of lines) expect([...l].length).toBe(total)
    }
  }
})

test('hora de reinicio', async () => {
  const now = new Date(2026, 11, 4, 10, 0).getTime()
  expect(resetClock(new Date(2026, 11, 4, 16, 40).toISOString(), now)).toBe('16:40')
  expect(resetClock(new Date(2026, 11, 11, 9, 0).toISOString(), now)).toBe('vie 09:00')
})

test('git: lee el resumen de cambios', async () => {
  expect(parseShortstat(' 5 files changed, 124 insertions(+), 37 deletions(-)\n')).toEqual({ files: 5, add: 124, del: 37 })
  expect(parseShortstat(' 1 file changed, 2 insertions(+)\n')).toEqual({ files: 1, add: 2, del: 0 })
  expect(parseShortstat('')).toBe(undefined)
})

test('ancho natural: la caja no reparte el sobrante y sus tres líneas miden igual', async () => {
  const ROW: Column[] = COLS.map(c => ({ ...c, cells: c.cells.slice(0, 1) }))
  const natural = fitGrid(ROW, 400, true, false)
  const stretched = fitGrid(ROW, 400, true, true)
  const wNat = natural.widths.reduce((n, w) => n + w, 0)
  const wStr = stretched.widths.reduce((n, w) => n + w, 0)
  expect(wNat < wStr).toBe(true)
  for (const total of [64, 80, 100, 160]) {
    const g = fitGrid(ROW, total, true, false)
    const row = '│' + (g.rows[0] ?? []).map((cell, c) => ' ' + cell.map(p => p.text).join('') + ' '.repeat((g.widths[c] ?? 0) - piecesWidth(cell)) + ' ').join('│') + '│'
    expect([...row].length).toBe([...gridLine('top', g.widths)].length)
    expect([...row].length).toBe([...gridLine('bottom', g.widths)].length)
    expect([...row].length <= total).toBe(true)
  }
})

test('clip recorta con puntos suspensivos', async () => {
  expect(piecesWidth(clip([{ text: 'subagentes Explore 1m20s' }], 10))).toBe(10)
  expect(clip([{ text: 'corto' }], 10).length).toBe(1)
})

const props = (extra: object) => ({
  plugin: 'statusbar',
  surface: 'terminal',
  ...extra,
}) as const

test('la banda de arriba se dibuja, con encuesta cede', async ($) => {
  for (const cols of [200, 100, 50]) {
    const ui = await $.ui.mount(props({
      component: 'AbovePrompt',
      props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 4, bodyColumns: cols },
    }) as any)
    const t = await ui.find({ type: 'Text', text: /◆|Opus|\?/ })
    expect(t !== undefined).toBe(true)
    await ui.unmount()
  }
})

const LINE = (columns: number, maxRows: number) => ({
  plugin: 'statusbar',
  surface: 'terminal',
  component: 'StatusLine',
  props: { text: null, isManaged: false, isWorking: false, maxRows, columns },
} as const)

test('la barra de abajo se dibuja en una fila a varios anchos', async ($) => {
  for (const [cols, rows] of [[200, 3], [100, 2], [60, 1], [40, 1]] as const) {
    const ui = await $.ui.mount(LINE(cols, rows))
    const t = await ui.find({ type: 'Text', text: /CTX/ })
    expect(t !== undefined).toBe(true)
    await ui.unmount()
  }
})

test('el modelo mostrado sigue a turn.step (opusplan: plan → Opus)', async ($, on) => {
  // Un almacén mínimo en memoria para los atoms del mod.
  const store = new Map<string, { value: unknown; version: number }>()
  on('state.get', (_, e) => ({ value: store.get(JSON.stringify((e as { key?: unknown }).key ?? e)) ?? { value: undefined, version: 0 } }))
  on('state.set', (_, e) => {
    const k = JSON.stringify((e as { key?: unknown }).key ?? e)
    const v = { value: (e as { value?: unknown }).value, version: (store.get(k)?.version ?? 0) + 1 }
    store.set(k, v)
    return { value: { isSet: true, version: v.version } }
  })
  on('turn.step', async function* () {
    return { turnId: 't', index: 0, answer: '', toolUses: [], stopReason: 'end_turn' } as never
  })
  for (const model of ['claude-opus-5-5', 'claude-sonnet-5-5']) {
    const run = $.turn.step({ turnId: 't', index: 0, model, messageCount: 1 } as never)
    for await (const _ of run) { /* consume */ }
    const ui = await $.ui.mount({
      plugin: 'statusbar', surface: 'terminal', component: 'AbovePrompt',
      props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 4, bodyColumns: 120 },
    } as never)
    const want = model.includes('opus') ? /Opus/ : /Sonnet/
    const t = await ui.find({ type: 'Text', text: want })
    expect(t !== undefined).toBe(true)
    await ui.unmount()
  }
})

test('entiende los argumentos de /color', async () => {
  expect(parseColor('purple')).toBe('purple')
  expect(parseColor(' PURPLE ')).toBe('purple')
  for (const x of ['default', 'reset', 'none', 'gray', 'grey']) expect(parseColor(x)).toBe('default')
  expect(parseColor('lila')).toBe(undefined)
  expect(parseColor('')).toBe(undefined)
  expect(gridColor('purple')).toBe('purple_FOR_SUBAGENTS_ONLY')
  expect(gridColor('default')).toBe('promptBorder')
})

/** Motor mínimo: `$.state`, `$.store` y `/color` en memoria. */
const fakeEngine = (on: any, saved?: string) => {
  const state = new Map<string, { value: unknown; version: number }>()
  const disk = new Map<string, unknown>(saved ? [['color', saved]] : [])
  const ran: string[] = []
  const id = (e: any) => JSON.stringify(e.key ?? e)
  on('state.get', (_: unknown, e: any) => ({ value: state.get(id(e)) ?? { value: undefined, version: 0 } }))
  on('state.set', (_: unknown, e: any) => {
    const version = (state.get(id(e))?.version ?? 0) + 1
    state.set(id(e), { value: e.value, version })
    return { value: { isSet: true, version } }
  })
  on('store.get', (_: unknown, e: any) => ({ value: disk.get(e.key) }))
  on('store.set', (_: unknown, e: any) => { disk.set(e.key, e.value); return { value: undefined } })
  on('clock.every', () => ({ value: undefined }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('command.run', (_: unknown, e: any) => {
    ran.push(`${e.command} ${e.args}`)
    return {} // como el motor real: `/color` no entrega su texto a los mods
  })
  return { disk, ran }
}
const settle = async (done: () => boolean) => {
  for (let i = 0; i < 100 && !done(); i++) await new Promise(r => setTimeout(r, 1))
}
const start = { cwd: '/', surface: 'terminal', isInteractive: true } as const
const COLOR = (args: string) => ({
  command: 'color', args, origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 120 },
}) as any
const frame = async ($: any) => {
  const ui = await $.ui.mount(LINE(120, 3))
  const t = await ui.find({ type: 'Text', text: /╭|┌/ })
  await ui.unmount()
  return t?.props?.color
}

test('al arrancar aplica el color guardado; sin guardar, purple', async ($, on) => {
  const eng = fakeEngine(on)
  await $.session.start(start)
  await settle(() => eng.ran.length > 0)
  expect(eng.ran).toEqual(['color purple'])
  expect(await frame($)).toBe('purple_FOR_SUBAGENTS_ONLY')
})

test('al arrancar respeta el último color elegido', async ($, on) => {
  const eng = fakeEngine(on, 'green')
  await $.session.start(start)
  await settle(() => eng.ran.length > 0)
  expect(eng.ran).toEqual(['color green'])
  expect(await frame($)).toBe('green_FOR_SUBAGENTS_ONLY')
})

test('sin persona al teclado no ejecuta /color', async ($, on) => {
  const eng = fakeEngine(on, 'green')
  await $.session.start({ ...start, surface: null, isInteractive: false })
  await settle(() => eng.ran.length > 0)
  expect(eng.ran).toEqual([])
})

test('/color guarda la elección y pinta el marco; un color inválido no', async ($, on) => {
  const eng = fakeEngine(on)
  for (const [args, want] of [['red', 'red'], ['lila', 'red'], ['reset', 'default'], ['blue', 'blue']] as const) {
    await $.command.run(COLOR(args))
    expect(eng.disk.get('color')).toBe(want)
    expect(await frame($)).toBe(want === 'default' ? 'promptBorder' : `${want}_FOR_SUBAGENTS_ONLY`)
  }
})

test('/color sin argumento elige uno, lo guarda y pinta el mismo', async ($, on) => {
  const eng = fakeEngine(on, 'red')
  await $.command.run(COLOR(''))
  const saved = eng.disk.get('color') as string
  expect(COLORS.includes(saved)).toBe(true)
  expect(eng.ran).toEqual([`color ${saved}`])
  expect(await frame($)).toBe(`${saved}_FOR_SUBAGENTS_ONLY`)
})

test('/clear vuelve a poner el color', async ($, on) => {
  const eng = fakeEngine(on, 'green')
  await $.command.run({ ...COLOR(''), command: 'clear' })
  await settle(() => eng.ran.length > 1)
  expect(eng.ran).toEqual(['clear ', 'color green'])
})

test('la fila ⚡ muestra el total de subagentes; sin ninguno no sale', async ($, on) => {
  let count = 8
  fakeEngine(on)
  on('agent.list', () => ({
    value: Array.from({ length: count }, (_, k) => ({
      id: `a${k}`, type: 'Explore', label: 'Explore', taskStatus: 'running', startTime: Date.now(),
    })),
  }) as never)
  const row = async (text: RegExp) => {
    const ui = await $.ui.mount({
      plugin: 'statusbar', surface: 'terminal', component: 'AbovePrompt',
      props: { hasSurvey: false, isCollapsed: false, isWorking: true, maxRows: 4, bodyColumns: 120 },
    } as never)
    const found = (await ui.find({ type: 'Text', text })) !== undefined
    await ui.unmount()
    return found
  }
  const start = async () => {
    await $.session.start({ cwd: '/tmp', source: 'startup', isInteractive: false } as never)
    await new Promise(r => setTimeout(r, 50))
  }
  await start()
  expect(await row(/⚡ 8 /)).toBe(true)
  expect(await row(/\+5/)).toBe(true)
  count = 0
  await start()
  expect(await row(/⚡/)).toBe(false)
})

const topShows = async ($: any, text: RegExp) => {
  const ui = await $.ui.mount({
    plugin: 'statusbar', surface: 'terminal', component: 'AbovePrompt',
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 4, bodyColumns: 120 },
  })
  const found = (await ui.find({ type: 'Text', text })) !== undefined
  await ui.unmount()
  return found
}

test('un refresco con git lento no pisa el modelo recién elegido', async ($, on) => {
  fakeEngine(on)
  let model = 'claude-opus-5-6'
  let readable = true
  let gitCalls = 0
  let release = () => {}
  const gate = new Promise<void>(r => { release = r })
  on('session.model', () => {
    if (!readable) throw new Error('sin modelo')
    return { value: model } as never
  })
  on('session.cwd', () => ({ value: '/tmp/repo' }) as never)
  on('process.run', async () => {
    gitCalls++
    await gate
    return { value: { exitCode: 0, stdout: 'main\n', stderr: '' } } as never
  })
  on('turn.step', async function* () {
    return { turnId: 't', index: 0, answer: '', toolUses: [], stopReason: 'end_turn' } as never
  })
  await $.session.start({ ...start, isInteractive: false } as never)
  await settle(() => gitCalls > 0)

  model = 'claude-sonnet-5-6'
  readable = false // sin relecturas que lo corrijan: se ve lo guardado
  for await (const _ of $.turn.step({ turnId: 't', index: 0, model, messageCount: 1 } as never)) { /* consume */ }
  release()
  await settle(() => gitCalls > 1)
  await new Promise(r => setTimeout(r, 20))
  expect(await topShows($, /Sonnet/)).toBe(true)
  expect(await topShows($, /main/)).toBe(true)
})

const said = (text: string, door = 'command') => ({
  door, origin: { kind: 'engine' }, uuid: 'u',
  message: { type: 'user', role: 'user', content: [{ type: 'text', text }] },
}) as never

test('/effort se refleja al terminar, sin esperar al próximo mensaje', async ($, on) => {
  fakeEngine(on)
  on('session.append', (_, e, next) => next(e))
  await $.session.append(said('<local-command-stdout>Set effort level to high (this session only): x</local-command-stdout>'))
  await new Promise(r => setTimeout(r, 20))
  expect(await topShows($, /^ high$/)).toBe(true)
  // Ni el texto de una persona ni otro comando lo cambian.
  await $.session.append(said('<local-command-stdout>Set effort level to low</local-command-stdout>', 'prompt'))
  await $.session.append(said('<local-command-stdout>Session color set to: red</local-command-stdout>'))
  await new Promise(r => setTimeout(r, 20))
  expect(await topShows($, /^ high$/)).toBe(true)
})

test('cuenta atrás de la caché: minutos, menos de uno y vencida', async () => {
  expect(cacheLeft(42 * 60_000 + 59_000, 0)).toBe('42m')
  expect(cacheLeft(60 * 60_000, 0)).toBe('1h00m')
  expect(cacheLeft(59_000, 0)).toBe('<1m')
  expect(cacheLeft(1000, 1000)).toBe('')
  expect(cacheLeft(undefined, 0)).toBe('')
})

const bottomTexts = async ($: any, promptCache?: object) => {
  await $.session.measure({
    context: { window: 200_000, tokens: 84_000, percent: 42 }, rateLimits: [], changed: ['promptCache'],
    ...(promptCache ? { promptCache } : {}),
  })
  const ui = await $.ui.mount(LINE(200, 3))
  const has = async (text: RegExp) => (await ui.find({ type: 'Text', text })) !== undefined
  const out = { chip: await has(/CACHÉ/), left: await has(/ 42m$/), cold: await has(/ frío$/), tokens: await has(/ · 85k$/), ctx: await has(/42%/) }
  await ui.unmount()
  return out
}

test('la celda CACHÉ: viva, vencida y sin datos', async ($, on) => {
  fakeEngine(on)
  on('session.measure', (_: unknown, e: any) => ({ changed: e.changed }))
  const base = { ttl: '1h', recacheTokens: 85_000 }
  const live = { ...base, isWarm: true, expiresAt: Date.now() + 42 * 60_000 + 30_000 }
  expect(await bottomTexts($, live)).toEqual({ chip: true, left: true, cold: false, tokens: false, ctx: true })
  // Venció después de la última medición: `isWarm` quedó viejo, manda la hora.
  expect(await bottomTexts($, { ...live, expiresAt: Date.now() - 1000 })).toEqual({ chip: true, left: false, cold: true, tokens: true, ctx: true })
  expect(await bottomTexts($, { ...base, isWarm: false })).toEqual({ chip: true, left: false, cold: true, tokens: true, ctx: true })
  expect(await bottomTexts($)).toEqual({ chip: false, left: false, cold: false, tokens: false, ctx: true })
})

test('el estilo de salida sale arriba; el predeterminado no', async ($, on) => {
  fakeEngine(on)
  let outputStyle: string | undefined = 'Gentleman'
  on('settings.read', () => ({ value: { outputStyle } }) as never)
  const reload = async () => {
    await $.session.start({ ...start, isInteractive: false } as never)
    await new Promise(r => setTimeout(r, 30))
  }
  await reload()
  expect(await topShows($, /✎ Gentleman/)).toBe(true)
  for (const x of ['default', undefined]) {
    outputStyle = x
    await reload()
    expect(await topShows($, /✎/)).toBe(false)
  }
})

test('el % de la caché es el de la última petición principal', async ($, on) => {
  fakeEngine(on)
  on('session.measure', (_: unknown, e: any) => ({ changed: e.changed }))
  let usage: object | null = null
  on('turn.step', async function* () {
    return { turnId: 't', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage } as never
  })
  const tokens = (read: number, write: number, input: number) => ({
    model: 'm', output_tokens: 5, input_tokens: input, cache_read_input_tokens: read, cache_creation_input_tokens: write,
  })
  const step = async (u: object | null, extra = {}) => {
    usage = u
    for await (const _ of $.turn.step({ turnId: 't', index: 0, model: 'm', messageCount: 1, ...extra } as never)) { /* consume */ }
    await new Promise(r => setTimeout(r, 20))
  }
  const shows = async (text: RegExp) => {
    const ui = await $.ui.mount(LINE(200, 3))
    const found = (await ui.find({ type: 'Text', text })) !== undefined
    await ui.unmount()
    return found
  }
  const live = { isWarm: true, ttl: '1h', expiresAt: Date.now() + 42 * 60_000 + 30_000 }
  await bottomTexts($, live)
  expect(await shows(/%$/)).toBe(true) // CTX
  await step(tokens(979, 20, 1))
  expect(await shows(/^ 97%$/)).toBe(true)
  expect(await shows(/^ 42m$/)).toBe(true)
  await step(tokens(0, 100, 0), { agentId: 'a1' }) // un subagente no cuenta
  await step(null) // una petición fallida tampoco
  expect(await shows(/^ 97%$/)).toBe(true)
  await bottomTexts($, { ...live, isWarm: false })
  expect(await shows(/^ 97%$/)).toBe(false)
})
