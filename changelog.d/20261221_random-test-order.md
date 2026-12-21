<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Random test order
-->

# Changed (2026-12-21 — Random test order)

- Unit tests now run in random order inside every file. A failure prints the
  seed that repeats it with `vitest run --sequence.seed=<seed>`. Three test
  files that relied on an earlier test's state now start from their own.
