<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — A refused request says what helps
-->

# Fixed (2026-12-27 — a refused request says what helps)

- When the server refuses a request without a reason, every page says what a
  person can do, such as signing in again or trying again in a few minutes. It
  no longer shows a line such as "Request failed (503)".
- An answer that carries only a code or a list for the program is no longer
  shown as raw JSON; the page uses its own sentence.
- Starting to listen while a gateway answers without JSON no longer shows the
  error of the JSON parser.
