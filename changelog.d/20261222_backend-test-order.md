<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Test order with a real backend
-->

# Fixed (2026-12-22 — Test order with a real backend)

- Unit tests that share one real backend run in their written order, because later
  tests use the records that earlier ones create. All other tests stay in random
  order.
