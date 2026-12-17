<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara Frontend — JavaScript budget for the tactile transducer unit
-->

# Changed (2026-12-17 — JavaScript budget for the tactile transducer unit)

- `config/web-baseline.json` raises the `javascriptBytes` budget by 32 KiB, from 2,424,832 B to
  2,457,600 B (owner decision 2026-12-17). `totalBytes`, the CSS, the largest-asset and the HTML
  ceilings are unchanged.
- The tactile transducer unit added 16,166 B to the export: 2,420,605 B before it, 2,436,771 B
  after it, measured on local builds. That covers the 17-profile transducer catalogue with its
  citations, the Shokz air+bone routing, the controllers' dose-limiter wiring, and the 2,974 B
  dose worklet. The budget had 4,227 B of headroom before the unit and has about 21 KB after it.
- `config/wasm-provenance.json` matches the backend record again. The backend refreshed only the
  input fingerprint; the shipped bytes are unchanged.
