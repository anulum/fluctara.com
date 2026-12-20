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

## Connecting a source

On the Devices screen, select a catalogue entry and a discovered device.
Permission to use an unrecognised device applies only to that selection.
Switching devices clears the checkbox. For a synthetic source, enter a positive
heart rate in BPM or a positive frequency in Hz.

Switching accounts clears the displayed connections, readings, selections and
montage. The page closes its browser sensor connections. A pairing that finishes
after the switch is disconnected before it can open another account's socket.
Server devices remain associated with their owner.

## Design Principles

- **Honest integration status:** Every anatomical interface carries its confirmed catalogue truth rendered as explicit text rather than colour alone:
  - `adapter_implemented_unqualified` — `Adapter implemented · not yet hardware-qualified`
  - `browser_surface_unqualified` — `Browser surface (static claim · not hardware-qualified)` (shown exclusively for browser-local audio, visual, microphone, WebSerial, and WebHID surfaces once the server catalogue has loaded)
  - `simulated_unqualified` — `Simulated · not hardware-qualified`
  - `operator_access_required` — `Needs operator access`
  - `not_integrated` — `Not integrated`
  - `catalog_unconfirmed` — `Catalogue not loaded — status unknown` (while loading), `Catalogue unavailable — status unknown` (when the catalogue request fails), or `Status unknown — no catalogue entry` (when the catalogue returns empty or omits an integration value for a server-catalogued site). No interface claims an implemented adapter before the server catalogue confirms it.
- **Live runtime reflection:** Connected server devices (physical or synthetic), live browser sensor-bus streams (`BrowserSensorBusPanel`, including Polar H10 PMD, Polar Verity Sense PMD optical PPG/PPI, Muse BLE, OpenBCI, and WebSerial NDJSON), quality-gated or consent-refused streams, and active audio playback update marker states (`Live`, `Simulated stream`, `Refused / quality gated`, `Idle`) without inventing telemetry. When biometric consent refusal tears down browser sensor-bus sessions, the corresponding markers immediately leave `Live` and surface `Refused / quality gated`.
- **Closed-loop path overlay:** Users can step through the five documented measure → decide → act loops (`Server Macro`, `SWS PLAS`, `θ–γ PAC`, `0.1 Hz RSA`, `Breath Pacer`) using the controls above the figure. Selecting a loop shows all its sites from the front. A filter or posterior view that hides an endpoint hides the route. A refused endpoint stops its animation. The phase sequence illustrates routing and timing independently of device telemetry. It does not start stimulation or connect to a sensor.
- **Reading the figure** – Circles identify inputs and diamonds identify outputs. Use **Upper body** to enlarge the head and chest, **Anatomy** to toggle organs, and **Measure**, **Decide** or **Act** to hold a phase. **Play** resumes automatic stepping. The RSA diagram branches to tactile and audio cues. Breath Pacer accepts a belt or acoustic input.
- **Accessibility & strict CSP:** Every marker is keyboard reachable (`Tab`, `Enter`, `Space`), backed by an `aria-live="polite"` inspector panel and a collapsible plain-text reference table. Motion respects both `prefers-reduced-motion: reduce` and an explicit `Pause motion` toggle, removing pulse animations completely when reduced motion is active. No inline `style=` attributes or external network requests are used.
- **Non-medical boundary:** Fluctara is not a medical device and no biosignal adapter is hardware-qualified yet.

If the server refuses biometric processing or another tab announces withdrawal of biometric consent, the browser stops forwarding measurements, discards queued sends, clears projections and disconnects paired sensors. A system device picker may stay open. If pairing finishes later, the panel releases the device without starting a new stream. After granting consent again, pair the device again to resume.

## Local BrainFlow connections

When connecting a discovered device through BrainFlow, use **ExG montage** to assign a modality to a shared data row. Enter the preset and physical row number from the board descriptor, then choose EEG, EMG, ECG or EOG. Each preset and row pair can appear once. Leave the montage empty to use the board defaults.

Assignments apply to the current connection. Connecting requires the device and optional biometric processing grants for the signed-in account. The server validates the assignments against its installed BrainFlow descriptor before opening the board.

## Interactive volume

Choose **3D volume** on Devices to load the local WebGL 2 viewer. Drag or use
the arrow keys to rotate, press Home to reset and adjust Section to cut back
the front of the model. Switch between the surface, heart and lungs, nerves
or all layers. Select a marker or use **Inspect sensory site** to open the same
device details as the 2D map. Markers are projected through the model so they
remain available across slices. Head framing is disabled for pathways that
extend below the neck. Choose **No loop overlay** to inspect the chest in detail.

The 192 × 384 × 72 field is a procedural illustration. Breathing and
neural highlights are illustrative. The pulse defaults to 60 bpm. Fresh R–R
intervals from an active Polar H10, generic BLE heart-rate source or synthetic
heart-rate stream can set the pulse tempo. Timing is extrapolated from the frame
timestamp, without beat synchronisation. The label distinguishes simulation
from device input. After five seconds without a fresh frame, the illustration
resumes its default tempo. The existing device state and filters control the visible sites
and pathway gates. Reduced motion stops automatic animation. If WebGL 2 is
unavailable or the context is lost, the 2D atlas retains the selection.
