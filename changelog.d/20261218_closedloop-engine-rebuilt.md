<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — The app ships the closed-loop engine rebuilt from its reorganised sources
-->

# Changed (2026-12-18 — the app ships the closed-loop engine rebuilt from its reorganised sources)

- The app's `fluctara_wasm_bg.wasm` and `fluctara_worklet_wasm_bg.wasm` are the engines rebuilt from the server's reorganised closed-loop sources, and `config/wasm-provenance.json` records them. They render the same audio bit for bit; the worklet engine stays under its 120,000-byte budget at 118,523 bytes.
