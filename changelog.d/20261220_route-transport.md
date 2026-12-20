<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Closed-loop worklet
-->

# Fixed (2026-12-20 — changing audio outputs)

- Switching outputs clears the previous device’s transport and numeric delay.
  Tier-1 playback waits for fresh evidence, even if an earlier device request
  completes late. The session shows the current route refusal while telemetry catches up.
  Changes during audio startup invalidate the old measurement before playback.
  A default selection cannot qualify a different device still reported by the browser.
