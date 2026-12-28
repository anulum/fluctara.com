<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Frontend architecture
-->

# Architecture

## What this repository is

The Fluctara web application served at app.fluctara.com: a Next.js application exported as static files, with all
data and computation behind the backend API (the separate `fluctara` repository). The browser renders audio and
visuals locally through Web Audio worklets and canvas/WebGL code; it holds no server credentials. How the app fits with
the backend, the native engine and the deployment is mapped in the backend repository's
[ECOSYSTEM.md](https://github.com/anulum/fluctara/blob/main/ECOSYSTEM.md).

## Boundaries

- **Build:** `next build --webpack` produces `out/`; `postbuild` compacts the audio worklets and finalises the
  service-worker manifest from the built bytes. `pnpm web:gate` enforces byte budgets and PCM parity of the packaged
  worklets.
- **Offline copy:** `src/lib/offline-copy.ts` registers `public/sw.js` once a page has loaded and is idle, and asks it
  for one small group of files after another. The worker checks each file against its digest from the build. See the
  [resilience runbook](docs/operations/WEB_RESILIENCE_RUNBOOK.md#browser-and-service-worker-update-recovery).
- **Runtime:** static files behind Caddy (`operations/caddy/fluctara.caddy`), which sets the security headers and
  Content-Security-Policy and proxies `/api` and WebSockets to the backend on the same origin.
- **API:** every request goes through the typed client modules in `src/lib/`; session cookies, CSRF state and the
  cross-tab Web Locks coordination are described in
  the [workspace guide](docs/workspaces.md#browser-sessions-and-local-data).
- **Local data:** preferences, unsynced notes and the offline shell cache live in browser storage, keyed by account;
  privacy controls clear each store separately and report any store the browser refused to clear.
- **Release:** `deploy.sh` builds a commit with a green hosted CI run, transfers an immutable release, checks it byte
  for byte, switches the `current` symlink atomically, verifies live routes and restores the previous release on any
  failed check.

## Decisions

Architecture decisions are recorded under [docs/adr/](docs/adr/). The threat model is
[docs/THREAT_MODEL.md](docs/THREAT_MODEL.md).

## Validation

`pnpm preflight` runs every CI gate a checkout can run, and `pnpm ci:commands` proves it against the workflows; see
[CONTRIBUTING.md](CONTRIBUTING.md).
