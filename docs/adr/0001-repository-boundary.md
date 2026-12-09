<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — ADR 0001: repository boundary
-->

# ADR 0001 — Frontend and backend live in separate repositories

- **Status:** accepted (records the existing structure, 2026-11-18)

## Context

The product has a browser application and a backend service with different toolchains (Node/pnpm versus
Python/Rust), different release mechanics (static files behind Caddy versus a systemd service) and different test
infrastructure.

## Decision

The browser application lives in this repository and is released as a static export; the backend lives in the
`fluctara` repository. They share only the HTTP and WebSocket API. Each repository has its own CI, release script and
release SHA; a release of one never implies a release of the other.

## Consequences

- API changes are coordinated through the API contract and the frontend's consumption checks (`pnpm api:consumption`).
- Routes the backend links to from e-mail are listed in `deploy.sh` so a release cannot drop them.
- Security policies, changelogs and governance files exist in both repositories.
