<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Python requirement locks
-->

# Fixed (2026-12-30 — Python requirement locks)

- The refresh command now keeps the licence headers of the web checks.
  Bandit and Scriv read the new versions of their shared dependencies
  in the same run. Preflight and the specialised CI shard check the
  refresh offline using local wheels.
