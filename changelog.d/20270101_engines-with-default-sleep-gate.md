<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2027 Miroslav Šotek. All rights reserved.
© Code 2020–2027 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Engines with the default sleep gate
-->

# Changed (2027-01-01 — Engines with the default sleep gate)

- The browser engines keep a sleep gate in front of slow-wave cues themselves.
  The app attaches its gate as before. A pause of more than two seconds in the
  EEG now begins the minute of steady deep sleep again, also while another
  sensor goes on. Until now the cues went on in that case.
