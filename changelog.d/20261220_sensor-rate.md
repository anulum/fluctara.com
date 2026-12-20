<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Sensor packet rates
-->

# Fixed (2026-12-20 — Sensor packet rates)

- Closed-loop audio now rejects sensor packets with a missing, zero or
  invalid sampling rate on both transports. The message port previously
  treated some of these packets as 250 Hz data.
