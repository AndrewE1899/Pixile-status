# Pixile Control public status handoff

Reviewed `AndrewE1899/Pixile-admin` at `ed01ab1`, including `README.md`, `CONTINUATION.md`, `src/core.js`, and the console branding. The anonymous GET branch in `src/core.js` selects only `status` records with `public === true` and emits `{ incidents: [{ id, name, status, startsAt?, endsAt? }] }`. Scheduled maintenance shares this array. The route requires a configured DB and audit key before reaching that branch, and shares the 180-request/minute ingress budget. It has no service scope, typed incident impact, timeline, availability history, or source observation timestamp. Legacy mode displays published notices and never infers operational service health from them.

The Control Sites project reported `admin.pixile.co` pending with TLS pending validation when checked. The managed resolver could not resolve the hostname directly, and its network proxy blocked the public GET. Control's platform deployment has a restricted audience. No anonymous production payload was verified. Complete the Control DNS/TLS and public ingress setup before enabling live integration. Keep administrative routes and sessions protected if the public read route is exposed through separate ingress.

## Minimal upstream change

Add an anonymous `GET /api/v1/status/summary` alongside the existing GET in `src/core.js`, after the configuration and rate-limit checks and before session handling. Keep the existing route backward compatible. Serve JSON with the following fields.

| Field | Contract |
| --- | --- |
| `version` | Integer 1. |
| `observedAt` | UTC Unix seconds for when Control obtained the authoritative snapshot. Preserve it through caching. |
| `services` | Complete approved public roster, including entries with no observation. Each entry has a unique opaque public slug `id`, approved display `name`, `state` of `operational`, `degraded`, `outage`, or null, and `observedAt` in UTC Unix seconds or null. Both are null if an approved observation is absent. |
| `incidents` | Only explicitly published records. Each has approved public `name`, display `status`, Boolean `active` for incident lifecycle, `impact` of `degraded`, `outage`, or `maintenance`, and `serviceIds` containing approved public service slugs or null for explicit ecosystem scope. Maintenance requires integer `startsAt` and `endsAt` with start inclusive and end exclusive. Incident dates are optional UTC Unix seconds. |

Use an explicit opt-in public roster that maps internal service IDs to public slugs and display names. Project the latest authorized observation for each roster entry using the stored measurement time, never the HTTP response time. The stored telemetry currently contains request count, error count, latency, and a receipt timestamp. Define and approve the health classifier and evidence requirements before emitting a state. Missing telemetry, zero-traffic measurements, and lack of a heartbeat are insufficient evidence for an outage. Use independently observed availability or equivalent approved signals for outage claims. Map published record scope to public slugs before emission. Never broaden private-only scope to global. Review titles for disclosure and exclude all other fields, including stored record IDs, credentials, metrics, internal hostnames, admin data, and unpublished incidents.

Keep authenticated `POST /api/v1/heartbeat` as a service-side write. Register services and deliver credentials through their secret managers, then verify real observations arriving at Control. Configure Pixile Accounts separately for administrative access. Its integration alone does not provide service telemetry or a public summary.

Before switching Status to `STATUS_FEED_MODE=summary`, verify an anonymous GET against the real Control deployment. Confirm roster coverage, source and service timestamps, private-record exclusion, explicit impact scopes, and an actual service reporting cycle. Set `STATUS_FEED_URL=https://admin.pixile.co/api/v1/status/summary`, restart or redeploy, and compare the public Status page with approved Control observations through an outage, maintenance interval, and recovery. Add timeline or uptime UI only after a separate source contract provides reviewed production history.
