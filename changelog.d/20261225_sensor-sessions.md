<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Sensor sessions and 3D markers
-->

# Fixed (2026-12-25 — Sensor sessions and 3D markers)

- A browser sensor waits for a measurement before its marker lights up.
  Each stream returns to idle after 4.5 seconds without a reading.
  Reconnecting a device discards replies from its previous session.
- The 3D view distinguishes live and simulated signals by shape, colour
  and text. The selected reference has room for its name on small screens.
