<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Weekly quality checks
-->

# Added (2026-12-21 — Weekly quality checks)

- Generated-input tests hold the browser safety dose, the haptic scale, the
  flight-record hash and the acoustic dose to their rules. A state machine
  checks that the dose meter does not depend on how audio is split.
- A weekly workflow mutates the safety, session and consent modules, reports
  unused code and undeclared dependencies for review, and tries the newest
  dependency versions within their declared majors.
- The session tests now cover lineage comparison, failed token rotation and
  every route that changes the sign-in cookie.
