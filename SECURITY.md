<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Frontend security policy
-->

# Security policy

## Supported versions

Only the build currently deployed at [app.fluctara.com](https://app.fluctara.com) and the matching `main` branch
receive security fixes. Earlier builds are replaced by the next release, never patched in place.

[Release evidence](docs/operations/WEB_RESILIENCE_RUNBOOK.md) identifies the application as `pkg:npm/fluctara-app` with its release version.
The lifecycle record distinguishes publication from the confirmed end of support for a previous deployment.
A public advisory includes a paired CSAF VEX document for the same version.
An empty advisory list makes no claim about product impact.

## Reporting a vulnerability

E-mail **protoscience@anulum.li** with the subject `[security] fluctara.com`, a description, the affected page or
file and steps to reproduce. Do not open a public issue or discussion for a vulnerability.

## Response timeline

- Acknowledgement: within 48 hours
- Assessment: within 7 days
- Fix: within 30 days for critical, 90 days for non-critical findings

## Scope

- The Next.js application (`src/`, `public/`, the generated service worker and audio worklets)
- Build, verification and deployment scripts (`scripts/`, `deploy.sh`) and the Caddy policy (`operations/caddy/`)
- CI workflows (`.github/workflows/`)

The backend API has its own policy in the `fluctara` repository.
