<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Frontend complexity checks
-->

# Added (2026-12-20 — function complexity checks)

- CI and local preflight now check cyclomatic complexity in application code,
  browser worklets and build scripts. New functions may score at most 10.
  Existing functions above 10 may only keep or reduce their score.
- Run `pnpm complexity` to check the limits. After simplifying a function,
  run `pnpm complexity --update` and include the reduced limits in the change.
