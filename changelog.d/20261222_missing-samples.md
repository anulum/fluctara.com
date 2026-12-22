<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Missing sensor samples
-->

# Fixed (2026-12-22 — Missing sensor samples)

- A serial sensor line with a missing sample is refused. The app read `null`, an empty text and
  `true` as the numbers 0, 0 and 1.
- A device name that is not valid UTF-8 is refused with a clear message.
