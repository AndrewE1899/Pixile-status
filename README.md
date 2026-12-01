# Pixile Status

A public, server-rendered status page for the Pixile ecosystem. Pixile Control is the authoritative source. Visitors require no account. The page refreshes every 60 seconds and supports system, light, and dark appearance.

## Run and deploy

Use Node 24. Run `npm test`, `npm run build`, and `npm start`. The Node server listens on loopback port 3000 by default. Run one process behind a TLS reverse proxy and put `STATUS_CACHE_PATH` on a persistent volume writable by that process. It polls continuously, including without visitors, and atomically replaces its last-good cache. Forward the site over HTTPS and redirect HTTP to HTTPS.

The Sites deployment uses `dist/server/index.js` and the D1 binding `DB`. Apply `drizzle/0001_status.sql` before serving. The Worker refreshes on the first request after each polling deadline. While visitors have the page open, their 60-second refresh drives that cadence. D1 persists the last good snapshot across instances and a database lease prevents concurrent upstream requests. Use the Node deployment if continuous polling without visitors is required.

Add `status.pixile.co` to the hosting project. Configure the provider-issued CNAME and ownership/certificate validation records at the authoritative DNS provider. Use DNS-only records where the hosting provider requires them. Wait for both domain and TLS to become active, then verify anonymous HTTPS access to `/` and `/api/status`. For self-hosting, point the hostname at the reverse proxy and issue a certificate covering `status.pixile.co`.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `STATUS_FEED_URL` | `https://admin.pixile.co/api/v1/status` | Trusted public HTTPS endpoint. Use a URL without credentials, query strings, or fragments. |
| `STATUS_FEED_MODE` | `control` | Reads the roster and probe results from the Control public status feed. |
| `STATUS_POLL_SECONDS` | `60` | Server poll interval, 30–60 seconds. |
| `STATUS_MAX_AGE_SECONDS` | `900` | Maximum check age in Control mode, in seconds. |
| `STATUS_CACHE_PATH` | `.status-cache.json` | Node cache file. |
| `PORT` | `3000` | Node loopback port. |

The adapter sends anonymous GET requests with an eight-second timeout, rejects redirects and invalid payloads, backs off exponentially to 15 minutes, and honors longer `Retry-After` values. The browser sees only normalized public fields and generic feed errors. Legacy retrieval time is identified as retrieval time. Probe freshness uses the stored check timestamp. A check older than 15 minutes is Unknown. Recent polling cannot renew an expired check. A stale snapshot remains visible with a warning while the feed recovers.

See [Control integration](CONTROL-HANDOFF.md) for the live feed contract and verification steps.
