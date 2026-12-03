import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionRateLimit } from 'claude-code'

import type { Reading } from '../types'

const reading = atom({ plugin: 'usage-band', key: 'reading' } as const, { isCacheWarm: false } as Reading)
const isMaster = atom({ plugin: 'usage-band', key: 'isMaster' } as const, false)

// Asks the model to raise the ambition of the request itself; it does not call another model.
const MASTER = 'Treat the request below as a first draft. Silently rewrite it to be more ambitious and complete, then do that version. Say in one line what you widened.\n\nRequest: '

async function refresh($: EngineInterface) {
  const u = await $.session.usage()
  const now = await $.clock.now()
  const limit = (kind: string) => u.rateLimits.find((r: SessionRateLimit) => r.kind === kind)?.percentUsed
  const expiresAt = u.promptCache?.expiresAt
  await update($, reading, () => ({
    contextPercent: u.context.percent,
    fiveHour: limit('five_hour'),
    sevenDay: limit('seven_day'),
    cacheLeftMs: expiresAt === undefined ? undefined : Math.max(0, expiresAt - now),
    isCacheWarm: u.promptCache?.isWarm ?? false,
  }))
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    // the cache countdown has to tick between turns, so the band redraws every 30s
    $.clock.every(30_000, () => void refresh($))
    await refresh($)
    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    await refresh($)
    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    if (e.command || e.isMeta || !(await read($, isMaster))) return next(e)
    await update($, isMaster, () => false)
    return next({ ...e, text: MASTER + e.text })
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const r = await read($, reading)
    const master = await read($, isMaster)
    const { Box, Button, Text } = $.ui.resolve(e)
    const pct = (n?: number) => (n === undefined ? '-' : `${Math.round(n)}%`)
    const cache = r.cacheLeftMs === undefined ? 'no cache' : r.isCacheWarm ? `warm ${Math.ceil(r.cacheLeftMs / 60000)}m` : 'cold'

    return (
      <Box>
        <Text dimColor>
          context {pct(r.contextPercent)} | 5h {pct(r.fiveHour)} | 7d {pct(r.sevenDay)} | cache {cache}{' '}
        </Text>
        <Button
          key="master"
          label={master ? 'Master prompt: on' : 'Master prompt'}
          onPress={() => update($, isMaster, v => !v)}
        />
      </Box>
    )
  })
}
