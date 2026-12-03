<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Cymatics workspace contract
-->

# Cymatics workspace

Open **Create & explore → Cymatics** (`/cymatics`) after signing in. Choose a study, its controls, a palette and image dimensions, then select **Render still image**. The six studies use `fluctara.cymatics.v2`; the resulting opaque RGB PNG contains the exact controls and implementation metadata.

| Study | Meaning of its controls |
|---|---|
| Chladni | A signed modal grid on a unit square. `m` and `n` select mathematical modes; frequency is an annotation and does not determine a physical plate mode. |
| Faraday | An artistic polar J0 field on a unit disc. Frequency is an artistic driver, amplitude scales the field, and damping is dimensionless. |
| Lissajous | One inclusive parameter turn. X/Y are cycles per turn; phase shifts X in radians. |
| Oscilloscope | Explicitly declared generated tones at exact sample times, with optional signed weights. The trace is not a recording of your selected audio file. |
| Spectrum | Exactly one supplied numeric PCM signal or a one-second generated-tone example. Silence has no detected peak. |
| SCPN | A static layer-to-mode mapping. Phase is retained for replay and is not applied to the field. |

All eleven retained frequency selections are available. Their labels distinguish frequency examples, cultural traditions and the nominal Schumann reference. The client verifies each selection's historical category and provenance together with its exact frequency. They do not establish EEG activity, health effects or live geophysical measurements. Six palettes change display styling only. The medium catalogue distinguishes actual mathematical studies, the separate membrane gallery, and unavailable sand/3D solvers.

## Preserve and replay a result

**Download PNG** and **Download replay JSON** belong to the displayed result. Editing the form leaves those downloads unchanged until another result is rendered. Downloads become available after the browser decodes the PNG at its declared dimensions.

The JSON export uses `fluctara.cymatics-export.v1` and records the image request, numerical model, actual implementation, mathematical basis and `qualified_visual_output: false`. Importing this export loads controls without automatically rendering, saving, playing audio or restoring live-motion consent. A `fluctara.cymatics-workspace.v1` preference file is also accepted. Unknown versions, extra fields and invalid bounds are refused.

**Save displayed controls** explicitly stores that result's controls in your account. Reload and delete use authenticated owner-scoped operations. If a save/delete response fails, the app reports an unknown saved state and requires a successful reload before another write. A request cancellation cannot prove that a server write was rolled back.

The existing privacy export/delete controls include saved cymatic settings. A saved supplied-signal spectrum contains its explicitly retained numeric snapshot; it does not contain the original audio file. Playback permission and live-motion consent are never persisted. Switching accounts destroys the previous local workspace.

## Follow a live session or local audio file

You can follow either an active persistent session (`/session` compiled/protocol slots or live `/closedloop` actuation via the **Live cymatics** link in the persistent audio bar) or a local audio file played in the shared audio player. Following an active session reuses its live Web Audio `AnalyserNode` across route navigation without stopping playback; opt-in follow, local field, and numeric PCM stream consent are bound strictly to the active playback identity and revoked immediately whenever that source stops, pauses, or is replaced. Numeric spectrum observations are sent to `POST /api/v1/cymatics/peak`, as for a local file.

For local files, select an audio file and press **Play** in the shared audio player. The file remains in your browser. Playback uses the app's existing audio graph and analyser; Cymatics does not create a second player, request microphone permission or upload the file.

If the browser cannot play the file, the player shows the app's translated playback-refusal message. Select a supported file and press Play again. Selecting a replacement does not start it automatically.

Enable **local 60/120 FPS isoluminant field (no audio frames sent)** to render a real-time WebGPU/WebGL2 (with 2D canvas fallback) constant-luminance quadrature Chladni, Faraday, Lissajous, trace or dihedral sacred-geometry field directly from the browser's native `AnalyserNode` and `AudioContext.getOutputTimestamp()` + `outputLatency` clock, with configurable audiovisual phase offset (`-180°` to `+180°`). All six palettes are projected onto the ITU-R BT.1702-3 constant relative-luminance plane (`Y = 0.18`) with linear red ratio capped below `0.80` (`<= 0.72`), sending zero audio frames over the network.

Enable **live image updates and sending numeric audio frames** deliberately when you also want exportable still snapshots updated from playback. Bounded frames from the actual analyser then go to the authenticated spectrum API. The existing backend computes the still-study spectrum; the browser does not implement another FFT. Frames are sampled sequentially, with at least one second between completed observations.

- Spectrum renders the supplied observed PCM frame.
- Faraday uses the detected peak as an artistic driver.
- Chladni updates its frequency annotation while keeping your modal indices.
- Lissajous, the declared-tone oscilloscope and static SCPN keep their independent still controls while remaining available in the local 60/120 FPS isoluminant field. Select Spectrum to inspect the playing signal as an exportable still.

Silence has no detected peak and leaves the last still image unchanged. Pause, Stop, completion, source replacement, account changes and unmount stop following and local motion. Hiding the page or enabling OS/app reduced motion also pauses playback and revokes consent. Returning to the page does not restart playback or following. Static rendering remains available.

If the initial snapshot request fails, the last still remains available and snapshot consent is revoked. Once live following is established, transient mid-stream network hiccups retry automatically without revoking consent or interrupting the local 60/120 FPS field; a sustained outage revokes snapshot consent cleanly, and the error clears when a subsequent explicit retry succeeds.

These mathematical/artistic images do not qualify visual stimulation, calibrated plate/fluid physics or a health intervention. The separate visual gallery and delivery qualification retain their own limits.
