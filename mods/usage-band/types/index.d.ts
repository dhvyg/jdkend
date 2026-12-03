export type Reading = {
  contextPercent?: number
  fiveHour?: number
  sevenDay?: number
  cacheLeftMs?: number
  isCacheWarm: boolean
}

declare module 'claude-code' {
  interface PluginState {
    'usage-band': { reading: Reading; isMaster: boolean }
  }
}
