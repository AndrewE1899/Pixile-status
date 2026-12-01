import { present } from './status.js'

const titles = {
  unavailable: 'Status unavailable', stale: 'Status data is stale', operational: 'All systems operational',
  outage: 'Service outage reported', degraded: 'Degraded performance', maintenance: 'Maintenance in progress',
  incident: 'Active incident reported', issues: 'Services experiencing issues'
}

const esc = value => String(value).replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character])
const date = value => {
  const iso = new Date(value * 1000).toISOString()
  return '<time datetime="' + iso + '">' + iso.slice(0, 19).replace('T', ' · ') + ' UTC</time>'
}
const badge = state => '<span class="badge" data-state="' + state + '"><i></i>' +
  ({ operational:'Operational', outage:'Outage', degraded:'Degraded', maintenance:'Under maintenance', issues:'Experiencing issues', stale:'Unknown', missing:'Unknown' })[state] + '</span>'

function records(items, empty, maintenance = false) {
  if (!items.length) return '<p class="empty">' + empty + '</p>'
  return '<ul>' + items.map(item => '<li><div><strong>' + esc(item.name) + '</strong>' +
    (item.affected ? '<div class="meta">'+esc(item.affected)+'</div>' : '') +
    (item.description ? '<p>'+esc(item.description)+'</p>' : '') + (item.expectedImpact ? '<p>Expected impact: '+esc(item.expectedImpact)+'</p>' : '') +
    (item.startsAt ? '<div class="meta">' + date(item.startsAt) + (item.endsAt ? ' to ' + date(item.endsAt) : '') + '</div>' : '') +
    '</div><span class="record-status">' + esc(maintenance ? item.status : item.status === 'Scheduled' ? 'Under maintenance' : item.status) +
    '</span></li>').join('') + '</ul>'
}

export function content(status) {
  const { state, observedAt, retrievedAt, feed, stale, services, active, upcoming, history=[] } = status
  const reason = feed === 'unreachable' ? (stale ? 'Updates are delayed. Showing the last available readings.' : 'The status feed is unreachable.')
    : stale ? 'The latest source report has expired.'
    : state === 'unavailable' ? (services.length ? 'One or more services are awaiting a recent check.' : 'Pixile Control has not published service health in this feed.')
    : state === 'operational' ? 'All listed services have a recent healthy observation.' : 'Check the affected services and notices below.'
  const unavailable = feed === 'unreachable' && !stale
  const empty = description => unavailable ? 'Waiting for the public status feed.' : stale ? 'None in the last available report.' : description
  return `<main id="status-content" aria-label="System status">
    <section class="hero" data-state="${state}" data-has-report="${Boolean(observedAt || retrievedAt)}" aria-labelledby="status-heading">
      <span class="hero-icon" aria-hidden="true">${state === 'operational' ? '<svg viewBox="0 0 20 20" width="20" height="20" fill="none"><path d="m4 10 4 4 8-8" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>' : state === 'unavailable' || state === 'stale' ? '·' : '!'}</span>
      <div><div class="eyebrow">ECOSYSTEM STATUS</div><h1 id="status-heading">${titles[state]}</h1>
        <p>${reason}</p>
      </div>
    </section>
    ${active.some(x=>x.status==='Scheduled')?'<section class="panel" aria-label="Active maintenance"><h2>Maintenance in progress</h2>'+records(active.filter(x=>x.status==='Scheduled'),'')+'</section>':''}
    <section aria-labelledby="services-heading"><h2 id="services-heading">Services</h2><div class="panel">${services.length
      ? '<ul>' + services.map(row => '<li><div><strong>' + esc(row.name) + '</strong>' +
        '</div>' + badge(row.state) + '</li>').join('') + '</ul>'
      : '<p class="empty">' + empty('No public service observations are available.') + '</p>'}</div></section>
    <section aria-labelledby="incidents-heading"><h2 id="incidents-heading">Active incidents</h2><div class="panel">${records(active.filter(x=>x.status!=='Scheduled'), empty('No active incidents published.'))}</div></section>
    <section aria-labelledby="maintenance-heading"><h2 id="maintenance-heading">Scheduled maintenance</h2><div class="panel">${records(upcoming, empty('No upcoming maintenance published.'), true)}</div></section>
    <section><h2>Maintenance history</h2><div class="panel">${records(history,empty('No completed maintenance published.'),true)}</div></section>
  </main>`
}

const logo = '<span class="pixile-mark" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></span><span class="pixile-wordmark">pixile<span aria-hidden="true">.</span></span>'
function page(status) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="description" content="Public service status, incidents, and maintenance for the Pixile ecosystem.">
  <title>Pixile Status</title><link rel="stylesheet" href="/style.css"><script src="/app.js" defer></script></head><body>
  <header><div class="wrap"><a class="brand" href="/">${logo}<span class="brand-product">Status</span></a>
  <button id="theme" type="button" hidden>Theme <span id="theme-name"></span></button></div></header>
  <div class="wrap">${content(status)}<p id="refresh-notice" role="status" hidden></p>
  <footer><span>Pixile Status</span><span>Source · Pixile Control</span></footer></div></body></html>`
}

const css = `*{box-sizing:border-box}
:root{color-scheme:light dark;--bg:#f6f7f9;--panel:#fff;--ink:#202127;--muted:#656977;--line:#e1e3e8;--hero:#fff5ef;--signal:#9b461f}
@media(prefers-color-scheme:dark){:root:not([data-theme]){--bg:#16181e;--panel:#20232c;--ink:#fafafa;--muted:#b5b9c7;--line:#393e4a;--hero:#322822;--signal:#ffae83}}
:root[data-theme=dark]{color-scheme:dark;--bg:#16181e;--panel:#20232c;--ink:#fafafa;--muted:#b5b9c7;--line:#393e4a;--hero:#322822;--signal:#ffae83}
:root[data-theme=light]{color-scheme:light}
body{margin:0;background:var(--bg);color:var(--ink);font:1rem/1.55 Inter,system-ui,sans-serif}a{color:inherit}button{font:inherit}
.wrap{max-width:880px;padding-inline:24px;margin:auto}header{background:var(--panel);border-bottom:1px solid var(--line)}header .wrap{display:flex;align-items:center;justify-content:space-between;min-height:72px;gap:12px}
.brand{display:flex;align-items:center;gap:7px;text-decoration:none;font-size:1.22rem;font-weight:750;white-space:nowrap}.brand-product{color:var(--muted);font-weight:550}
.pixile-mark{display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:repeat(3,1fr);gap:8%;width:26px;height:26px;flex:none;margin-right:3px}.pixile-mark i{background:#3154d4;border-radius:23%}.pixile-mark i:nth-child(3){background:#9daee8}.pixile-mark i:nth-child(6){grid-column:1;grid-row:3}.pixile-wordmark{font:800 1.42rem/1 Arial,sans-serif;letter-spacing:-.065em}.pixile-wordmark span{color:#3154d4}.pixile-wordmark{color:light-dark(#162443,#f2f5ff)}
button{color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:6px 10px;cursor:pointer;font-size:.875rem}button span{color:var(--muted);margin-left:4px}
main{padding-top:48px}.hero{display:flex;gap:20px;background:var(--hero);border:1px solid var(--line);border-inline-start:4px solid var(--signal);border-radius:13px;padding:30px}
.hero-icon{display:grid;place-items:center;flex:none;width:42px;height:42px;border:1px solid currentColor;border-radius:50%;color:var(--signal);font-weight:700;font-size:1.5rem;line-height:1}.eyebrow{font-weight:700;color:var(--signal);font-size:.875rem;letter-spacing:.11em}
h1{margin:3px 0 5px;font-size:clamp(1.8rem,5vw,2.5rem);line-height:1.14;letter-spacing:-.045em}p{margin:0}
section+section{margin-top:27px}h2{margin:0 0 8px;font-size:1.125rem}.panel{background:var(--panel);border:1px solid var(--line);border-radius:10px}
ul{margin:0;padding:0;list-style:none}li{display:flex;align-items:center;justify-content:space-between;gap:10px;overflow-wrap:anywhere}li+li{border-top:1px solid var(--line)}
li,.empty{padding:14px 17px}.empty,.meta,.record-status,footer,#refresh-notice{color:var(--muted)}.meta,.record-status{font-size:.875rem}
.badge{font-size:.875rem;font-weight:650;white-space:nowrap;color:var(--signal);display:inline-flex;gap:7px;align-items:center}.badge i{width:7px;height:7px;border-radius:50%;background:currentColor}
[data-state=operational]{--signal:light-dark(#176347,#77d8ac);--hero:light-dark(#edf8f2,#1d342d)}
[data-state=outage]{--signal:light-dark(#ac2a36,#ff9ca6);--hero:light-dark(#fff0f0,#39252b)}
[data-state=issues],[data-state=degraded],[data-state=incident]{--signal:light-dark(#80570c,#f3c571);--hero:light-dark(#fff6dc,#342e20)}
[data-state=maintenance]{--signal:light-dark(#305e9d,#a4c8ff);--hero:light-dark(#edf4ff,#252e41)}
footer{display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-top:32px;border-top:1px solid var(--line);padding:15px 0 26px;font-size:.875rem}#refresh-notice{margin-top:12px}
@media(max-width:520px){.wrap{padding-inline:16px}main{padding-top:25px}.hero{padding:18px 14px;gap:12px}.hero-icon{width:32px;height:32px}.brand{font-size:1.1rem}li{align-items:flex-start}}
`

const script = `
const root = document.documentElement
const theme = document.querySelector('#theme')
const themeName = document.querySelector('#theme-name')
const choices = ['system', 'light', 'dark']
let preference = 'system'
try { preference = localStorage.getItem('pixile-theme') || 'system' } catch {}
if (!choices.includes(preference)) preference = 'system'
function applyTheme() {
  if (preference === 'system') delete root.dataset.theme
  else root.dataset.theme = preference
  themeName.textContent = preference[0].toUpperCase() + preference.slice(1)
}
applyTheme()
theme.hidden = false
theme.addEventListener('click', () => {
  preference = choices[(choices.indexOf(preference) + 1) % choices.length]
  try { localStorage.setItem('pixile-theme', preference) } catch {}
  applyTheme()
})
function localTimes(){
 document.querySelectorAll('time[datetime]').forEach(el=>{el.textContent=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'long'}).format(new Date(el.dateTime))})
}
localTimes()
const notice = document.querySelector('#refresh-notice')
let delay = 60000
async function refresh() {
  try {
    const response = await fetch('/status-fragment', { cache: 'no-store', signal: AbortSignal.timeout(12000) })
    if (!response.ok) throw new Error()
    const current = document.querySelector('#status-content')
    const next = new DOMParser().parseFromString(await response.text(), 'text/html').querySelector('#status-content')
    if (!next) throw new Error()
    current.replaceWith(next)
    localTimes()
    notice.hidden = true
    delay = 60000
  } catch {
    const hero = document.querySelector('.hero')
    const heading = document.querySelector('#status-heading')
    if (hero.dataset.hasReport === 'true') {
      hero.dataset.state = 'stale'
      hero.querySelector('.hero-icon').textContent = '·'
      heading.textContent = 'Status data is stale'
      hero.querySelector('p').textContent = 'Updates are delayed. Showing the last available readings.'
    } else {
      hero.dataset.state = 'unavailable'
      hero.querySelector('.hero-icon').textContent = '·'
      heading.textContent = 'Status unavailable'
      hero.querySelector('p').textContent = 'The page could not refresh.'
    }
    notice.textContent = 'Updates will retry automatically.'
    notice.hidden = false
    delay = Math.min(delay * 2, 300000)
  } finally {
    setTimeout(refresh, delay)
  }
}
setTimeout(refresh, delay)
`

const headers = {
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer'
}

export async function route(request, state) {
  const path = new URL(request.url).pathname
  function send(body, type, status = 200) {
    return new Response(request.method === 'HEAD' ? null : body,
      { status, headers: { ...headers, 'Content-Type': type } })
  }
  if (!['GET', 'HEAD'].includes(request.method)) return send('Method unavailable', 'text/plain', 405)
  if (path === '/style.css') return send(css, 'text/css; charset=utf-8')
  if (path === '/app.js') return send(script, 'text/javascript; charset=utf-8')
  if (!['/', '/status-fragment', '/api/status'].includes(path)) return send('Page unavailable', 'text/plain', 404)
  let data
  try { data = await state() } catch { data = present(null, true, 0) }
  if (path === '/api/status') {
    const { state, feed, stale, services, active, upcoming } = data
    return send(JSON.stringify({ state, feed, stale, services: services.map(({ name, state }) => ({ name, state })), active, upcoming, history:data.history??[] }), 'application/json; charset=utf-8')
  }
  return send(path === '/' ? page(data) : content(data), 'text/html; charset=utf-8')
}
