/**
 * Host half of the UI plugin collection: it publishes the bundle config to the
 * browser half (currently the account-balance refresh cadence). The Client
 * module owns the readings and the rendering, and grows with each UI plugin.
 */

/** Global carrying the client-side refresh cadence. */
export const ACCOUNT_BALANCE_GLOBAL = '__DSH_ACCOUNT_BALANCE__'

/** Refresh cadence used when the row's config does not name a usable one. */
export const DEFAULT_REFRESH_INTERVAL_MS = 60_000

const MIN_REFRESH_INTERVAL_MS = 15_000
const MAX_REFRESH_INTERVAL_MS = 1_800_000

/**
 * Clamp the configured cadence to one a periodic account read can live with.
 * @param {unknown} value - raw `refreshIntervalMs` from the row config.
 * @returns the refresh interval in milliseconds.
 */
export function resolveRefreshInterval(value) {
  const configured = Number(value)
  if (!Number.isFinite(configured)) return DEFAULT_REFRESH_INTERVAL_MS
  return Math.min(MAX_REFRESH_INTERVAL_MS, Math.max(MIN_REFRESH_INTERVAL_MS, Math.round(configured)))
}

/**
 * Publish the cadence for the Client module of this same package.
 * @param {import('@deepseek-ai/cordis').Context} ctx - Host plugin context.
 * @param {{ refreshIntervalMs?: number } | undefined} config - this row's config.
 */
export function apply(ctx, config) {
  const refreshIntervalMs = resolveRefreshInterval(config?.refreshIntervalMs)
  ctx.on('webserver/index-inject', (table) => {
    table.push({ kind: 'global', name: ACCOUNT_BALANCE_GLOBAL, value: { refreshIntervalMs } })
  })
}
