const signals = ['operational', 'degraded', 'outage']
const impacts = ['degraded', 'outage', 'maintenance']
const timestamp = value => Number.isSafeInteger(value) && value > 0 && value <= 253402300799
const label = value => typeof value === 'string' && value.trim() && value.length <= 200
const key = value => typeof value === 'string' && /^[a-z0-9_-]{1,80}$/i.test(value)

export function adapt(raw, mode, now) {
  const summary = mode === 'summary'
  const control = mode === 'control'
  const hasRoster = control && Array.isArray(raw?.services)
  if (control && raw?.services !== undefined && !hasRoster) throw new Error('Invalid public roster')
  if (!Array.isArray(raw?.incidents) || (summary &&
      (raw.version !== 1 || !Array.isArray(raw.services) || !timestamp(raw.observedAt) || raw.observedAt > now))) {
    throw new Error('Invalid public feed')
  }
  const ids = new Set()
  const services = hasRoster ? raw.services.map(({ id, name, ok, observedAt }) => {
    if (!key(id) || ids.has(id) || !label(name) ||
        !((ok === null && observedAt === null) ||
          (typeof ok === 'boolean' && timestamp(observedAt) && observedAt <= now))) {
      throw new Error('Invalid service observation')
    }
    ids.add(id)
    return { id, name, ok, state: ok === null ? null : ok ? 'operational' : 'issues', observedAt }
  }) : summary ? raw.services.map(service => {
    const { id, name, state, observedAt } = service
    if (!key(id) || ids.has(id) || !label(name) ||
        !((state === null && observedAt === null) ||
          (signals.includes(state) && timestamp(observedAt) && observedAt <= raw.observedAt))) {
      throw new Error('Invalid service observation')
    }
    ids.add(id)
    return { id, name, state, observedAt }
  }) : []
  const windows = control ? (raw.maintenance ?? []).map(w => {
    if (!label(w.name) || !timestamp(w.startsAt) || !timestamp(w.endsAt) || w.endsAt < w.startsAt ||
        !['Upcoming','Ongoing','Completed','Canceled'].includes(w.phase) ||
        typeof w.description !== 'string' || typeof w.impact !== 'string' ||
        !(w.serviceIds === null || (Array.isArray(w.serviceIds) && w.serviceIds.every(id=>ids.has(id))))) throw new Error('Invalid maintenance feed')
    return {id:w.id,name:w.name,startsAt:w.startsAt,endsAt:w.endsAt,serviceIds:w.serviceIds,phase:w.phase,
      description:w.description,expectedImpact:w.impact,impact:'maintenance',status:'Scheduled',
      affected:w.serviceIds===null?'All Pixile services':services.filter(s=>w.serviceIds.includes(s.id)).map(s=>s.name).join(', ')||'Selected services'}
  }) : []
  const windowIds = new Set(windows.map(w=>w.id))
  const incidents = raw.incidents.filter(r=>!windowIds.has(r.id)).map(record => {
    const { name, status } = record
    const startsAt = record.startsAt ?? null
    const endsAt = record.endsAt ?? null
    if (!label(name) || !label(status) ||
        (startsAt !== null && !timestamp(startsAt)) || (endsAt !== null && !timestamp(endsAt)) ||
        (status === 'Scheduled' && (!startsAt || !endsAt || endsAt <= startsAt))) {
      throw new Error('Invalid public record')
    }
    if (hasRoster) {
      const serviceIds = record.serviceIds ?? null
      if (serviceIds !== null && (!Array.isArray(serviceIds) || !serviceIds.every(id => ids.has(id)))) {
        throw new Error('Invalid incident scope')
      }
      return { name, status, startsAt, endsAt, impact: null, serviceIds, active: null }
    }
    if (!summary) return { name, status, startsAt, endsAt, impact: null, serviceIds: null, active: null }
    const { impact, serviceIds, active } = record
    if (typeof active !== 'boolean' || !impacts.includes(impact) ||
        !(serviceIds === null || (Array.isArray(serviceIds) && serviceIds.length && serviceIds.every(id => ids.has(id)))) ||
        (impact === 'maintenance' && (!startsAt || !endsAt || endsAt <= startsAt))) {
      throw new Error('Invalid public impact')
    }
    return { name, status, startsAt, endsAt, impact, serviceIds, active }
  })
  return { observedAt: summary ? raw.observedAt : services.reduce((latest, service) => Math.max(latest, service.observedAt ?? 0), 0) || null, services, incidents, windows, summary, control }
}

const priority = ['outage', 'issues', 'degraded', 'maintenance']
const strongest = states => priority.find(state => states.includes(state))
const scheduled = record => record.impact === 'maintenance' || record.status === 'Scheduled'

export function present(snapshot, failed, now, maxAge = 120) {
  const { observedAt = null, services = [], incidents = [], summary = false, control = false } = snapshot ?? {}
  const stale = Boolean(snapshot && (failed || (summary && now - observedAt > maxAge)))
  const events=[...incidents,...(snapshot?.windows??[]).filter(w=>!['Completed','Canceled'].includes(w.phase))]
  const active = events.filter(record => scheduled(record)
    ? record.startsAt <= now && record.endsAt > now
    : record.active ?? !['resolved', 'closed', 'completed'].includes(record.status.toLowerCase()))
  const upcoming = events.filter(record => scheduled(record) && record.startsAt > now)
    .sort((a, b) => a.startsAt - b.startsAt)
  const rows = services.map(({ id, name, state, observedAt: sample, ok }) => {
    const evidence = !sample ? 'missing' : now - sample > maxAge ? 'stale' : state
    const applicable = active.filter(record => record.serviceIds === null || record.serviceIds.includes(id))
    const override = strongest([...applicable.map(record => record.impact), evidence])
    const maintenance = control && applicable.some(scheduled)
    return { name, state: maintenance ? 'maintenance' : override ?? evidence,
      observation: evidence, observedAt: sample, ...(control ? { ok } : {}) }
  })
  const applicableActive = control ? active.filter(record =>
    record.serviceIds === null ? rows.length > 0 : record.serviceIds.length > 0) : active
  const impact = strongest([...rows.map(row => row.state), ...applicableActive.map(record => record.impact),
    ...(applicableActive.some(scheduled) ? ['maintenance'] : [])])
  const state = !snapshot ? 'unavailable' : stale ? 'stale' : impact ??
    (applicableActive.length ? 'incident' : rows.length && rows.every(row => row.state === 'operational') ? 'operational' : 'unavailable')
  const publicRecord = r => ({name:r.name,status:r.status,startsAt:r.startsAt,endsAt:r.endsAt,...(r.affected?{affected:r.affected,description:r.description,expectedImpact:r.expectedImpact}:{})})
  const history=(snapshot?.windows??[]).filter(w=>w.phase!=='Canceled'&&(w.phase==='Completed'||w.endsAt<=now)).sort((a,b)=>b.endsAt-a.endsAt).map(w=>({...publicRecord(w),status:'Completed'}))
  return { state, observedAt, retrievedAt: snapshot?.retrievedAt ?? null, feed: failed ? 'unreachable' : snapshot ? 'available' : 'unreachable',
    stale, services: rows,
    history, active: active.map(publicRecord), upcoming: upcoming.map(publicRecord) }
}
