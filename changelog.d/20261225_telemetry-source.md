<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — EEG source labels
-->

# Fixed (2026-12-25 — EEG source labels)

- The device list and body map now identify simulated EEG and BrainFlow
  playback. When several devices are connected, a sample contributes
  channels and its simulation label only to its own connection.
- The device list counts EEG rows containing at least one finite reading.
  A zero reading counts, and an empty row does not.
