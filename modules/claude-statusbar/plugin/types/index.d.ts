export type Limit = { pct: number; resetsAt?: string }

export type Cache = {
  isWarm: boolean
  expiresAt?: number
  ttl: '5m' | '1h'
  /** Tokens que se vuelven a cachear si se enfría. */
  recacheTokens?: number
}

export type Usage = {
  ctxPct?: number
  ctxTokens?: number
  ctxWindow: number
  fiveHour?: Limit
  sevenDay?: Limit
  costUsd?: number
  cache?: Cache
  /** % de la entrada de la última petición que salió de la caché. */
  cacheHit?: number
  startedAt?: number
}

export type Diff = { files: number; add: number; del: number }
export type RunningAgent = { name: string; startedAt: number }

export type Info = {
  model: string
  folder: string
  branch: string
  subagents: number
  effort: string
  /** Estilo de salida; vacío si es el predeterminado. */
  style: string
  diff?: Diff
  agents: RunningAgent[]
}

declare module 'claude-code' {
  interface PluginState {
    statusbar: {
      now: number
      usage: Shaped<Usage>
      info: Shaped<Info>
      tools: number
      warned: Shaped<string[]>
      color: string
      colorApplied: boolean
    }
  }
}
