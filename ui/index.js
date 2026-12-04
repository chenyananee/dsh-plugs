/**
 * Host half of the UI plugin collection.
 *
 * Publishes the bundle config to the browser half (currently the account-balance
 * refresh cadence) and owns the authenticated route behind the session context
 * menu's "delete session" action. The route removes one persisted session log
 * directory and refuses live sessions, sessions with children, and logs another
 * process currently owns.
 */
import { rm } from 'node:fs/promises'
import { basename, dirname } from 'node:path'

/** Global carrying the client-side refresh cadence. */
export const ACCOUNT_BALANCE_GLOBAL = '__DSH_ACCOUNT_BALANCE__'

/** Refresh cadence used when the row's config does not name a usable one. */
export const DEFAULT_REFRESH_INTERVAL_MS = 60_000

/** Owner-authenticated exact route used by the session context menu. */
export const SESSION_DELETE_PATH = '/api/ui.deleteSession'

const MIN_REFRESH_INTERVAL_MS = 15_000
const MAX_REFRESH_INTERVAL_MS = 1_800_000
const MAX_SESSION_ID_LENGTH = 200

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

/** One refusal response: a stable code for the browser plus a diagnostic. */
function refusal(status, code, message) {
  return Response.json({ code, message }, { status, headers: { 'cache-control': 'no-store' } })
}

/** Whether a failed write claim means another owner holds the session. */
function isOwnershipError(error) {
  return error instanceof Error
    && (error.name === 'SessionAlreadyOwnedError' || error.name === 'SessionOwnershipLostError')
}

/**
 * The session-owned directory behind a persistence location, or undefined when
 * the location is not the JSONL backend's `<root>/--<cwd>--/<id>/<log>` shape.
 * @param {{ kind?: string, path?: string } | undefined} location - persistence location.
 * @returns the directory to remove, or undefined.
 */
function sessionDirectory(location) {
  if (location === undefined || location === null || location.kind !== 'jsonl') return undefined
  if (typeof location.path !== 'string' || location.path === '') return undefined
  const directory = dirname(location.path)
  const project = basename(dirname(directory))
  if (project !== '_no-cwd' && !(project.startsWith('--') && project.endsWith('--'))) return undefined
  return directory
}

/**
 * Delete one persisted session after the checks below pass.
 * @param {object} ctx - Host context with `sessions`, `sessionPersistence`.
 * @param {Request} request - POST JSON `{ sessionId }`.
 * @returns the HTTP response for the browser action.
 */
async function deleteSession(ctx, request) {
  if (request.method !== 'POST') return refusal(405, 'invalid', 'Method not allowed.')

  let body
  try {
    body = await request.json()
  } catch {
    return refusal(400, 'invalid', 'Invalid JSON body.')
  }
  const sessionId = body?.sessionId
  if (typeof sessionId !== 'string' || sessionId === '' || sessionId.length > MAX_SESSION_ID_LENGTH) {
    return refusal(400, 'invalid', 'Invalid session id.')
  }

  if (ctx.sessions.get(sessionId) !== undefined) {
    return refusal(409, 'open', 'The session is open. Close it before deleting.')
  }

  let snapshots
  try {
    snapshots = await ctx.sessionPersistence.list({ signal: request.signal })
  } catch {
    return refusal(500, 'storage', 'Unable to read session storage.')
  }

  const target = snapshots.find((snapshot) => snapshot.header.id === sessionId)
  if (target === undefined) return refusal(404, 'not-found', 'The session was not found.')

  const hasChild = snapshots.some((snapshot) => snapshot.header.parentSession === sessionId)
    || ctx.sessions.list().some((session) => session.header.parentSession === sessionId)
  if (hasChild) return refusal(409, 'children', 'The session has child sessions. Delete them first.')

  let snapshot = target
  if (sessionDirectory(snapshot.location) === undefined) {
    try {
      snapshot = await ctx.sessionPersistence.stat(sessionId, { signal: request.signal }) ?? target
    } catch {
      // Keep the list snapshot; the location check below decides.
    }
  }
  const directory = sessionDirectory(snapshot.location)
  if (directory === undefined) return refusal(409, 'no-log', 'The session has no stored log to delete.')

  // Claim the writer lease so another process cannot be writing this log. A
  // corrupt log may refuse to open; deleting it is still the requested outcome.
  let handle
  try {
    handle = await ctx.sessionPersistence.open(sessionId, 'write')
  } catch (error) {
    if (isOwnershipError(error)) return refusal(409, 'owned', 'The session is in use by another process.')
  }
  if (handle !== undefined) {
    try {
      await handle.close()
    } catch {
      // The directory is removed below either way.
    }
  }

  if (ctx.sessions.get(sessionId) !== undefined) {
    return refusal(409, 'open', 'The session became active. Close it and retry.')
  }

  try {
    await rm(directory, { recursive: true, force: true })
  } catch {
    return refusal(500, 'delete-failed', 'Unable to delete the session log.')
  }

  return Response.json({ ok: true }, { headers: { 'cache-control': 'no-store' } })
}

/**
 * Publish the cadence for the Client module and mount the delete route once its
 * Host services exist.
 * @param {import('@deepseek-ai/cordis').Context} ctx - Host plugin context.
 * @param {{ refreshIntervalMs?: number } | undefined} config - this row's config.
 */
export function apply(ctx, config) {
  const refreshIntervalMs = resolveRefreshInterval(config?.refreshIntervalMs)
  ctx.on('webserver/index-inject', (table) => {
    table.push({ kind: 'global', name: ACCOUNT_BALANCE_GLOBAL, value: { refreshIntervalMs } })
  })

  ctx.inject(['connection', 'sessions', 'sessionPersistence'], (scope) => {
    scope.effect(() => scope.connection.fetch.register({
      path: SESSION_DELETE_PATH,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: (request) => deleteSession(scope, request),
    }), 'ui: session delete route')
  })
}
