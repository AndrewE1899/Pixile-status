import { config, readFeed, view } from './poll.js'
import { route } from './site.js'

async function state(env) {
  const options = config(env)
  const db = env.DB
  const now = Math.floor(Date.now() / 1000)
  const bytes = new TextEncoder().encode(options.mode + ':' + options.url)
  const id = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
    byte => byte.toString(16).padStart(2, '0')).join('')
  const get = () => db.prepare('SELECT value, due FROM status_cache WHERE id = ?').bind(id).first()
  const row = await get()
  if (row?.due > now) return view(JSON.parse(row.value), options, now)
  const lease = now + 20
  const claimed = await db.prepare(`INSERT INTO status_cache (id, lease) VALUES (?, ?)
    ON CONFLICT(id) DO UPDATE SET lease = excluded.lease
    WHERE status_cache.lease <= ? AND status_cache.due <= ?
    RETURNING value`).bind(id, lease, now, now).first()
  if (!claimed) {
    const current = await get()
    return view(current?.value ? JSON.parse(current.value) : null, options, now)
  }
  const cache = await readFeed(options, claimed.value ? JSON.parse(claimed.value) : null)
  if (cache.failure) console.warn('Control status feed refresh failed', cache.failure)
  await db.prepare('UPDATE status_cache SET value = ?, due = ?, lease = 0 WHERE id = ? AND lease = ?')
    .bind(JSON.stringify(cache), cache.due, id, lease).run()
  return view(cache, options)
}

export default { fetch: (request, env) => route(request, () => state(env)) }
