<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara Frontend — Tactile transducer profiles and the in-graph vibration-dose limiter
-->

# Added (2026-12-17 — tactile transducer profiles and the in-graph vibration-dose limiter)

- The tactile stem ships 17 primary-source transducer calibration profiles and Shokz air+bone
  routing, inside `[25, 80] Hz` and at or below `-12 dBFS`.
- The vibration dose is now limited on the output the transducer receives. The new
  `fluctara-tactile-dose-v1` `AudioWorklet` (`public/tactile-dose-worklet.js`) sits between the
  ceiling and the transducer. It runs the Rust ISO 2631-1 / ISO 5349-1 limiter of the worklet
  engine, which counts every sample and scales it by a taper that never rises and ends in
  silence at the exposure limit value.
- `createTactileDoseLimiter` verifies the worklet and the engine against the runtime module
  manifest. Tactile output refuses to start without a running limiter, and the discrete
  multichannel attach requires one.
- `setDoseTaperGain` now only caps the limiter's gain. A caller may lower the digital proxy
  limits, never raise them.
- The controller status carries the limiter's last dose report. A profile switch that would
  count dose differently needs a restart.
- Removed: the TypeScript dose tracker, which only the tests used. The browser proof now
  renders the production graph: the gain of a strict-limit render against a default render of
  the same stem starts at 1, never rises, and ends in exact silence. Headphone channels stay
  bit-exact.
- The worklet is compacted and listed in the runtime module manifest like the other worklets,
  and `pnpm test:tactile-dose-worklet` covers it in full.
