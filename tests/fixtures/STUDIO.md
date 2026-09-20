<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Studio fixture notes
-->

# Studio contract fixtures

`studio-binaural-float32.wav` uses the same native binaural defaults at 192000 Hz,
32-bit IEEE float stereo, 0.1 seconds. It contains 19200 frames and 153644 bytes.
SHA-256: `149c1c439635dfde2f98c9708d24076908a69996c3b4c65cc4ed6604d2a1fecb`.
This fixture preserves the Max preset's actual encoding, which differs from
16-bit integer PCM.

Generated from authenticated local GET /api/v1/audio/generators and POST /api/v1/audio/binaural with the installed native engine. Binaural:400Hz carrier,10Hz beat,0.8amplitude,0phase,0.1seconds,44100Hz,16-bit stereo. SHA256:0146f0de8db59681f8036b72f150ea57908a89dbb3af79c2cbb82d23020482b7. Synthetic digital signal; no human measurements. The schema fixture is an example wire response; real-browser integration must also fetch the live local endpoint so this snapshot cannot substitute for drift detection.

`capability-catalogue.json` holds the catalogue aliases and minimum tiers exported from the backend capability policy
(`fluctara.platform.capability_policy.CATALOGUE_ALIASES` and `CATALOGUE_MINIMUMS`, backend `3346a23e`).
`tests/e2e/capability-projection.ts` stamps it into a fresh `capability-projection.v1` response for browser specs.
