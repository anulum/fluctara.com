<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Device disconnect and account changes
-->

# Fixed (2026-12-25 — Device disconnect and account changes)

- A confirmed disconnect removes the device from the list and body map
  even if the next status request fails. Other signals keep their deadlines.
- A delayed status response from a previous account no longer triggers
  a request for the current account's latest frame.
