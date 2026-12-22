<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Console warnings in tests
-->

# Fixed (2026-12-22 — Console warnings in tests)

- The vagal rhythms page gave its allowance and its player the same React key,
  so React could duplicate or drop one of them.
- An emptied number field of the tinnitus and protocol sound forms is empty
  instead of holding an invalid number.
- The studio editor keeps an optional generator setting editable when a saved
  project does not contain it.
- A console warning now fails the unit test that causes it, including the
  message about updates outside act(). The tests that caused that message
  now wait for the page to settle.
