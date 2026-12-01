import assert from 'node:assert/strict'
import test from 'node:test'
import { adapt, present } from '../src/status.js'
import { readFeed, view } from '../src/poll.js'
import { route } from '../src/site.js'

const now = 1700000000
const healthy = () => ({
  version: 1, observedAt: now, incidents: [],
  services: [
    { id: 'a', name: 'Service A', state: 'operational', observedAt: now - 60 },
    { id: 'b', name: 'Service B', state: 'operational', observedAt: now - 30 }
  ]
})
const show = (raw, time = now) => present(adapt(raw, 'summary', time), false, time)

test('every listed service needs fresh healthy evidence', () => {
  assert.equal(show(healthy()).state, 'operational')
  assert.equal(show({ ...healthy(), services: [] }).state, 'unavailable')
  assert.equal(present(adapt({ incidents: [] }, 'legacy', now), false, now).state, 'unavailable')
  const data = healthy()
  Object.assign(data.services[0], { state: null, observedAt: null })
  data.services[1].observedAt = now - 121
  const result = show(data)
  assert.equal(result.state, 'unavailable')
  assert.deepEqual(result.services.map(s => s.state), ['missing', 'stale'])
})

test('a partial outage leaves unrelated services operational', () => {
  const data = healthy()
  data.incidents.push({ name: 'Published outage', status: 'Investigating', active: true, impact: 'outage', serviceIds: ['a'] })
  assert.deepEqual(show(data).services.map(s => s.state), ['outage', 'operational'])
  assert.equal(show(data).state, 'outage')
  data.incidents[0].active = false
  assert.equal(show(data).state, 'operational')
  data.services[1].state = 'degraded'
  assert.equal(show(data).state, 'degraded')
})

test('maintenance is active only inside its configured interval', () => {
  const data = healthy()
  data.incidents.push({ name:'Public window', status:'Scheduled', active:true, impact:'maintenance',
    serviceIds:['b'], startsAt:now + 5, endsAt:now + 15 })
  assert.equal(show(data).upcoming.length, 1)
  assert.equal(show(data, now + 5).state, 'maintenance')
  assert.deepEqual(show(data, now + 5).services.map(s => s.state), ['operational', 'maintenance'])
  assert.equal(show(data, now + 15).state, 'operational')
  const legacy = adapt({ incidents: [{ name:'Window', status:'Scheduled', startsAt:now, endsAt:now + 15 }] }, 'legacy', now)
  assert.equal(present(legacy, false, now).state, 'maintenance')
})

test('timeouts, rate limits, cached reports and recovery retain the source timestamp', async () => {
  const options = { url:'https://feed.example/', mode:'summary', interval:45, maxAge:120 }
  let time = now
  const clock = () => time
  const read = (previous, fetcher) => readFeed(options, previous, fetcher, clock)
  const timeout = async () => { throw new DOMException('Timed out', 'TimeoutError') }
  assert.equal(view(await read(null, timeout), options, time).state, 'unavailable')
  const good = await read(null, async () => Response.json(healthy()))
  time += 45
  const failed = await read(good, async () => new Response(null, { status:429, headers:{ 'Retry-After':'180' } }))
  assert.equal(failed.due, time + 180)
  assert.equal(view(failed, options, time).state, 'stale')
  assert.equal(view(failed, options, time).observedAt, now)
  time += 180
  const cached = await read(failed, async () => Response.json(healthy()))
  assert.equal(view(cached, options, time).state, 'stale')
  const fresh = healthy()
  fresh.observedAt = time
  fresh.services.forEach(s => { s.observedAt = time })
  const recovered = await read(cached, async () => Response.json(fresh))
  assert.equal(view(recovered, options, time).state, 'operational')
  const regressed = await read(recovered, async () => Response.json(healthy()))
  assert.equal(view(regressed, options, time).observedAt, time)
  assert.equal(view(regressed, options, time).feed, 'unreachable')
})

test('invalid feeds do not become observations and private fields are dropped', async () => {
  const raw = healthy()
  raw.services[0].credentialHash = 'secret'
  raw.account = { confidential:true }
  raw.services[0].name = '<script>alert(1)</script>'
  const result = show(raw)
  const html = await (await route(new Request('https://status.example/'), () => result)).text()
  assert.match(html, /&lt;script&gt;alert/)
  assert.doesNotMatch(html, /<script>alert|secret|confidential/)
  raw.services[0].state = 'unknown'
  assert.throws(() => show(raw))
})

test('Control checks use a 15-minute freshness window and scoped maintenance', async () => {
  const options = { url:'https://feed.example/', mode:'control', interval:60, maxAge:900 }
  const data = { services:[
    { id:'a', name:'Service A', ok:true, observedAt:now-900, latencyMs:42, uptime:75, checks:4, windowSeconds:604800 },
    { id:'b', name:'Service B', ok:false, observedAt:now-50 },
    { id:'c', name:'Service C', ok:null, observedAt:null }
  ], incidents:[
    { name:'Window', status:'Scheduled', startsAt:now, endsAt:now+60, serviceIds:['b'] },
    { name:'Other incident', status:'Investigating', serviceIds:[] }
  ] }
  const good = await readFeed(options, null, async () => Response.json(data), () => now)
  const current = view(good, options, now)
  assert.deepEqual(current.services.map(s => s.state), ['operational','maintenance','missing'])
  assert.equal(current.state, 'maintenance')
  assert.equal(current.observedAt, now - 50)
  const html = await (await route(new Request('https://status.example/'), () => current)).text()
  assert.doesNotMatch(html, /response time|observed uptime|Latest service check/)
  const publicData = await (await route(new Request('https://status.example/api/status'), () => current)).json()
  assert.deepEqual(publicData.services[0], { name: 'Service A', state: 'operational' })
  assert.equal(publicData.observedAt, undefined)
  assert.match(html, /Unknown/)
  const blocked = await readFeed(options, good, async () => new Response(null,{status:503}), () => now+60)
  const delayed = view(blocked, options, now+60)
  assert.equal(delayed.state, 'stale')
  assert.deepEqual(delayed.services.map(s => s.state), ['stale','issues','missing'])
  assert.equal(delayed.services[0].observedAt, now-900)
  assert.equal(delayed.services[1].ok, false)
  data.services = [{ ...data.services[0], observedAt:now+60 }]
  data.incidents = [data.incidents[1]]
  const recovered = await readFeed(options, blocked, async () => Response.json(data), () => now+60)
  assert.equal(view(recovered, options, now+60).state, 'operational')
  assert.equal(present(adapt({incidents:[]},'control',now),false,now,900).state,'unavailable')
})

test('Published maintenance flows from announcement to banner and history with no duplicate incident',async()=>{
 const event={id:'window',name:'Storage upgrade',phase:'Upcoming',description:'Rolling update',impact:'Read-only access',startsAt:now+10,endsAt:now+90,serviceIds:['studio']}
 const payload={services:[{name:'Studio',id:'studio',ok:true,observedAt:now}],maintenance:[event],incidents:[{...event,status:'Scheduled'}]}
 const snapshot=adapt(payload,'control',now)
 const html=async at=>(await route(new Request('https://status.example/'),()=>present(snapshot,false,at,900))).text()
 const upcoming=await html(now)
 assert.match(upcoming,/Rolling update/);assert.match(upcoming,/Read-only access/);assert.match(upcoming,/datetime=/)
 const active=present(snapshot,false,now+10,900);assert.equal(active.active.length,1);assert.equal(active.services[0].state,'maintenance')
 assert.match(await html(now+10),/aria-label="Active maintenance"/)
 assert.equal(present(snapshot,false,now+90,900).history[0].name,'Storage upgrade')
 assert.doesNotMatch(await html(now+90),/aria-label="Active maintenance"/)
 event.phase='Canceled';const canceled=present(adapt(payload,'control',now),false,now+10)
 assert.equal(canceled.active.length+canceled.upcoming.length+canceled.history.length,0)
})
