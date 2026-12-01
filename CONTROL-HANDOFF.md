# Pixile Control integration

Pixile Status reads anonymous `GET https://admin.pixile.co/api/v1/status` server-side. The Control repository implements the read-only route using stored HTTPS probes, which Control schedules every five minutes. The browser refreshes Status every minute. Status needs no Control login, service credentials, or account data.

Control preserves `incidents` and adds `services`. In the live Control Services workspace an Owner must explicitly enable **Show on public status page** for each monitor, including Pixile Accounts. The public response projects the following service fields.

| Field | Meaning |
| --- | --- |
| `id`, `name` | Stable opaque public ID and owner-approved display name. |
| `ok`, `observedAt` | Boolean result of the last probe and the original UTC Unix second of the check. Both null when no current-target measurement is available. |
| `latencyMs` | Elapsed milliseconds for the latest check, or null. |
| `uptime`, `windowSeconds`, `checks` | Observed percent successful, reporting-window length, and sample count. The window is seven days and uptime is null without evidence. |

Published incidents can include `serviceIds`, which holds public IDs only. Null indicates ecosystem scope, and an empty list means the incident affects no published service. A scheduled window is active from `startsAt` inclusive to `endsAt` exclusive. Link the monitor to the Control service used by the incident to apply service-scoped maintenance.

To validate after an Owner opts in, compare the live Control monitor's check result and timestamp with the service in the public Control feed and in `https://status.pixile.co/api/status`. The Status page shows the same timestamp in UTC. Checks older than 900 seconds are Unknown. During a feed failure the last readings remain available with an updates-delayed message.
