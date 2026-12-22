<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Breath-only serial sensors
-->

# Changed (2026-12-22 — Breath-only serial sensors)

- A serial sensor that sends only a breath signal gives the supervisor no safety input, so the
  session stops after the three-second signal hold. A frame that grades its own signal quality keeps
  the session running.
