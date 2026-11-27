import { createServer } from 'node:http'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { config, readFeed, view } from './poll.js'
import { route } from './site.js'

const options = config(process.env)
const path = process.env.STATUS_CACHE_PATH || '.status-cache.json'
let cache = null
try {
  const saved = JSON.parse(await readFile(path, 'utf8'))
  if (saved.url === options.url && saved.mode === options.mode) cache = saved.cache
} catch (error) {
  if (error.code !== 'ENOENT') console.error('Could not read the status cache')
}

async function tick() {
  const now = Math.floor(Date.now() / 1000)
  if (!cache || now >= cache.due) {
    cache = await readFeed(options, cache)
    try {
      await writeFile(path + '.tmp', JSON.stringify({ url: options.url, mode: options.mode, cache }), { mode: 0o600 })
      await rename(path + '.tmp', path)
    } catch {
      console.error('Could not persist the status cache')
    }
  }
  const delay = Math.max(1000, cache.due * 1000 - Date.now())
  setTimeout(tick, Math.min(delay, 900000))
}

createServer(async (req, res) => {
  const response = await route(new Request(new URL(req.url, 'http://localhost'), { method: req.method }),
    () => view(cache, options))
  res.writeHead(response.status, Object.fromEntries(response.headers))
  res.end(Buffer.from(await response.arrayBuffer()))
}).listen(Number(process.env.PORT || 3000), '127.0.0.1')
void tick()
