<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Closed-loop worklet
-->

# Fixed (2026-12-20 — route measurements)

- Discard numeric loopback measurements when the output changes or disappears.
  A new device needs its own calibration. Invalid sensor delays now block
  Tier-1 admission even when the audio output has a valid calibration.
