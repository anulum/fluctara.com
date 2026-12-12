<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — In-app anatomical sensory body map documentation
-->

# In-App Sensory Body Map

The `/devices` screen renders an interactive anatomical sensory body map (`SensoryBodyMap`) backed by a pure contract and state-derivation layer (`src/lib/sensory-body-map-data.ts` and `src/lib/sensory-body-map.ts`).

## Design Principles

- **Honest integration status:** Every anatomical interface carries its confirmed catalogue truth rendered as explicit text rather than colour alone:
  - `adapter_implemented_unqualified` — `Adapter implemented · not yet hardware-qualified`
  - `browser_surface_unqualified` — `Browser surface (static claim · not hardware-qualified)` (shown exclusively for browser-local audio, visual, microphone, WebSerial, and WebHID surfaces once the server catalogue has loaded)
  - `simulated_unqualified` — `Simulated · not hardware-qualified`
  - `operator_access_required` — `Needs operator access`
  - `not_integrated` — `Not integrated`
  - `catalog_unconfirmed` — `Catalogue not loaded — status unknown` (while loading), `Catalogue unavailable — status unknown` (when the catalogue request fails), or `Status unknown — no catalogue entry` (when the catalogue returns empty or omits an integration value for a server-catalogued site). No interface claims an implemented adapter before the server catalogue confirms it.
- **Live runtime reflection:** Connected server devices (physical or synthetic), live browser sensor-bus streams (`BrowserSensorBusPanel`, including Polar H10 PMD, Polar Verity Sense PMD optical PPG/PPI, Muse BLE, OpenBCI, and WebSerial NDJSON), quality-gated or consent-refused streams, and active audio playback update marker states (`Live`, `Simulated stream`, `Refused / quality gated`, `Idle`) without inventing telemetry. When biometric consent refusal tears down browser sensor-bus sessions, the corresponding markers immediately leave `Live` and surface `Refused / quality gated`.
- **Closed-loop path overlay:** Users can step through the five documented measure → decide → act loops (`Server Macro`, `SWS PLAS`, `θ–γ PAC`, `0.1 Hz RSA`, `Breath Pacer`) drawn across both anterior and posterior anatomical views.
- **Accessibility & strict CSP:** Every marker is keyboard reachable (`Tab`, `Enter`, `Space`), backed by an `aria-live="polite"` inspector panel and a collapsible plain-text reference table. Motion respects both `prefers-reduced-motion: reduce` and an explicit `Pause motion` toggle, removing pulse animations completely when reduced motion is active. No inline `style=` attributes or external network requests are used.
- **Non-medical boundary:** Fluctara is not a medical device and no biosignal adapter is hardware-qualified yet.

## Local BrainFlow connections

When connecting a discovered device through BrainFlow, use **ExG montage** to assign a modality to a shared data row. Enter the preset and physical row number from the board descriptor, then choose EEG, EMG, ECG or EOG. Each preset and row pair can appear once. Leave the montage empty to use the board defaults.

Assignments apply to the current connection. Connecting requires the device and optional biometric processing grants for the signed-in account. The server validates the assignments against its installed BrainFlow descriptor before opening the board.
