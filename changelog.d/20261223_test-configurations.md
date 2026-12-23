<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Changelog fragment
-->

# Changed (2026-12-23 — test configuration)

- Playwright and Vitest suites now live in `config/test/`. The default
  commands and package scripts still work from the repository root. When
  passing a named configuration directly, include the new directory in its
  path, for example `--config config/test/playwright.nightly.config.ts`.
