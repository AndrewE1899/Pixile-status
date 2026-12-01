import { adapt, present } from './status.js'

export function config(env) {
  const url = new URL(env.STATUS_FEED_URL || 'https://admin.pixile.co/api/v1/status')
  const mode = env.STATUS_FEED_MODE || 'control'
  const interval = Number(env.STATUS_POLL_SECONDS ?? 60)
  const maxAge = Number(env.STATUS_MAX_AGE_SECONDS ?? (mode === 'control' ? 900 : 120))
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
      !['legacy', 'summary', 'control'].includes(mode) || !Number.isInteger(interval) || interval < 30 || interval > 60 ||
      !Number.isInteger(maxAge) || maxAge < interval || maxAge > 3600) throw new Error('Invalid status configuration')
  return { url: url.href, mode, interval, maxAge }
}

function retryAfter(value, now) {
  if (!value) return 0
  return /^\d+$/.test(value) ? Number(value) : Math.max(0, Math.ceil(Date.parse(value) / 1000 - now)) || 0
}

export async function readFeed(options, previous, fetcher = (...args) => globalThis.fetch(...args), now = () => Math.floor(Date.now() / 1000)) {
  let retry = 0
  let failure = "connection"
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 8000)
  try {
    const response = await fetcher(options.url, {
      method: 'GET', headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
      redirect: 'manual', signal: controller.signal
    })
    failure = response.ok ? 'format' : 'http-' + response.status
    retry = retryAfter(response.headers.get('Retry-After'), now())
    if (!response.ok || !/^application\/json\b/i.test(response.headers.get('Content-Type') ?? '')) {
      await response.body?.cancel()
      throw new Error('Public feed unavailable')
    }
    const reader = response.body.getReader()
    const decoder = new TextDecoder('utf-8', { fatal: true })
    let content = ''
    let bytes = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > 524288) {
        await reader.cancel()
        throw new Error('Public feed too large')
      }
      content += decoder.decode(value, { stream: true })
    }
    content += decoder.decode()
    const snapshot = adapt(JSON.parse(content), options.mode, now())
    if (snapshot.summary && snapshot.observedAt < (previous?.snapshot?.observedAt ?? 0)) throw new Error('Observation regressed')
    return { snapshot: { ...snapshot, retrievedAt: now() }, failures: 0, due: now() + Math.max(options.interval, retry) }
  } catch (error) {
    if (failure === 'connection') {
      const message = String(error?.message || '')
      if (controller.signal.aborted) failure = 'timeout'
      else if (/illegal invocation|incorrect this/i.test(message)) failure = 'fetch-context'
      else if (/dns|resolve/i.test(message)) failure = 'dns'
      else if (/certificate|tls/i.test(message)) failure = 'tls'
      else if (/loop|same.zone/i.test(message)) failure = 'routing'
    }
    const failures = (previous?.failures ?? 0) + 1
    return { snapshot: previous?.snapshot ?? null, failure, failures,
      due: now() + Math.max(retry, Math.min(900, options.interval * 2 ** Math.min(failures, 5))) }
  } finally {
    clearTimeout(timer)
  }
}

export function view(cache, options, now = Math.floor(Date.now() / 1000)) {
  return present(cache?.snapshot, !cache || cache.failures > 0 || now > cache.due + 15, now, options.maxAge)
}
