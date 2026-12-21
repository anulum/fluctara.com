<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Dependency canary selection
-->

# Fixed (2026-12-22 — Dependency canary selection)

- The weekly dependency canary runs only the unit tests that need no backend.
  Vitest ignored the exclusions it was given, so the canary failed on tests that
  could not start one.
