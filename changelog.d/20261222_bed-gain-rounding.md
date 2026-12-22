<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Bed gain rounding
-->

# Fixed (2026-12-22 — Bed gain rounding)

- The gain of a sound bed is rounded down to a value that the audio engine can store. Rounding to
  the nearest value could raise a bed at the limit above the peak ceiling by one rounding step.
