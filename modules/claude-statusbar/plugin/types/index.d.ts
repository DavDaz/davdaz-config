export type Limit = { pct: number; resetsAt?: string }

export type Usage = {
  ctxPct?: number
  ctxTokens?: number
  ctxWindow: number
  fiveHour?: Limit
  sevenDay?: Limit
  costUsd?: number
  startedAt?: number
}

export type Diff = { files: number; add: number; del: number }
export type RunningAgent = { name: string; startedAt: number }

export type Info = {
  model: string
  agent: string
  folder: string
  branch: string
  subagents: number
  effort: string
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
