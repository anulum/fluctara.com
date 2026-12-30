<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — minimatch 11.0.31
-->

# Security (2026-12-30 — development tools)

- Raised minimatch behind the TypeScript linter to 11.0.31. It closes
  GHSA-j45f-28x4-x885, where the time to read a pattern grows with the square
  of its length. The application does not contain the package.
