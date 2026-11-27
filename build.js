import { mkdir, readFile, writeFile } from 'node:fs/promises'

const modules = ['status', 'poll', 'site', 'worker']
const parts = await Promise.all(modules.map(async name =>
  (await readFile('src/' + name + '.js', 'utf8')).replace(/^import .*\n/gm, '')))
await mkdir('dist/server', { recursive: true })
await writeFile('dist/server/index.js', parts.join('\n'))
