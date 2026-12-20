<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara Frontend — JavaScript budget for the audio worklet fixes
-->

# Changed (2026-12-20 — JavaScript budget for the audio worklet fixes)

- `config/web-baseline.json` raises the `javascriptBytes` budget by 64 KiB, from 2,457,600 B to
  2,523,136 B (owner decision 2026-12-20). `totalBytes`, the CSS, the largest-asset and the HTML
  ceilings are unchanged.
- The eight real-time audio fixes of 2026-12-20 (output delay and route refusal, sensor rate
  validation, ambient clock, tonal ramps and phase bounds, loopback gap check, breath recovery)
  add 1,391 B to the export: 2,456,391 B before them and 2,457,782 B after them, measured on local
  builds. That was 182 B over the old budget, which had 1,209 B of headroom.
- The raise is larger than this batch needs because the application and the landing page are
  still growing; it leaves about 64 KB of headroom after the fixes.
