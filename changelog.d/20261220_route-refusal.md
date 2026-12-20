<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Output route refusal
-->

# Fixed (2026-12-20 — Output route refusal)

- Closed-loop audio now refuses invalid output delays at startup and when
  switching devices. A rejected update can no longer reuse the previous
  device’s measured latency.
