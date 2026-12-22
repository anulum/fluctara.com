<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Sensor channels by quantity and unit
-->

# Fixed (2026-12-22 — Sensor channels by quantity and unit)

- The local closed loop no longer treats every sensor channel as EEG. A heart rate, an oxygen value
  or a battery level used to reach the EEG control slot. Each channel now goes to a slot only when
  its measure and its declared unit fit that slot.
- The safety supervisor no longer reads other signals as an EEG peak. A beat interval of 900 ms
  counted as 900 µV, so the 0.1 Hz RSA demonstration stopped by itself after three seconds. Serial
  heart data now gives the supervisor a heart rate and an RMSSD.
- EEG that a serial sensor declares in volts, millivolts or nanovolts is converted to microvolts, and
  beat intervals in seconds to milliseconds. An EEG of 0.5 mV used to count as 0.5 µV and could not
  stop a session.
- A serial line must name its unit for every measure except EEG and heart rate, and a unit that does
  not fit the measure is refused before the frame is sent on. A full serial frame with missing,
  miscounted or non-finite samples is refused too.
