<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Bandit for the frontend's Python tooling
-->

# Added (2026-12-17 — Bandit for the frontend's Python tooling)

- `pnpm lint:python-security` runs Bandit 1.9.4 over every tracked Python file. Today these are the changelog renderer and the ambient fixture builder.
  - It runs at medium severity, the level the backend gate uses.
  - It runs in preflight and in the static-analysis job.
- Bandit comes from a new hash-locked set, `requirements-ci-bandit.txt`.
  - Its shared dependencies are constrained to the versions of the audit and lint sets.
  - `pnpm audit:python` audits it in a second pip-audit call, because pip-audit refuses a package listed in two files of one call.
  - The development container installs it too.
- Both files pass. The two Low findings in the renderer are its list-form subprocess call to Scriv.
