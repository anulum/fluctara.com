<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Concurrent device readings
-->

# Fixed (2026-12-25 — Concurrent device readings)

- The body map and device list show concurrent streams independently.
  Each signal expires even if the next status request fails. Older servers
  still use the latest data endpoint.
- A slow pulse frame no longer delays other readings. The 3D view
  switches to an illustrative pulse when the interval expires and
  labels replayed intervals as simulated.
