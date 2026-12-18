<!-- SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Studio native signal and revision inspection -->

# Inspect a Studio timeline

Choose Show signal inspector beside saved timeline playback. Opening it does
not start audio or reserve a listening start. Play saved timeline starts the
existing player through its usual account admission. Signal, Parameters and
Structure inspect that player and the current draft. Hide signal inspector or
Escape closes inspection; playback continues. Escape returns focus to its opener.

Signal shows successful connections recorded by the native audio owners:
generator, automation gain, scene envelope, mix, explicit channel crosspoints,
analysis and output. It reports actual input/output port numbers, native input
channel settings, factory-declared output channels, current gain, context rate,
audio frame and transport epoch. A native node's input channel count does not
measure delivered output channels. Source filters inside a worklet do not have
separate AudioNodes. Connections beyond an injected output sink are outside the
player's custody. Paths still connected during seek retirement remain labelled.

Search native nodes filters the map and its text tables. Choose a node or
connection for details. Relation tables show 25 connections per page. Native
graph pages contain at most 256 nodes and 512 connections; cross-page and capped
connections have an explicit omission count. Changing context discards the
previous selection. Inspection reads at most ten times per second while open.

Parameters shows the selected authored frame beside current native factory
configuration and AudioParam readings. Each row includes its unit, bounds,
source, automation parent and an explanation when a reading is unavailable.
The selected frame and the live audio clock can describe different moments.
Compiler phase describes the authored first cycle; current emitted phase is
unavailable because the worklet does not report it. Invalid documents or frames
display a refusal. Edit selected scene in Studio returns focus to the ordinary
scene editor; saving and undo retain their existing owners.

Structure identifies draft, stored and frozen playing revisions with their
project IDs and content SHA-256. A later save does not replace active playback.
Play saved deliberately replaces it through normal admission. Scene bodies form
the carrier lane; connected worklet URLs are generated implementation references.
Shared references are counted only on the observed graph page. The document
format has no separate external asset/layer references, and the project response
does not supply full parent history. Different projects never imply ancestry or
shared scene identity. Account changes clear the former graph and player.

Preview route controls submit temporary mode and pan through the existing
validated player command. Phase-sensitive stereo refuses mono. A refused command
retains the accepted route and valid playback. The inspector does not mutate
native nodes. New playback and saved audio exports use the existing identity
route; temporary preview routing does not change a saved document.

Latency values are browser graph-to-host and host-to-output estimates, with
missing values labelled Unavailable. They do not measure acoustic latency.
The listening owner returned a lease; inspection does not infer whether its
admission used online or offline rights. Native configuration does not certify
delivered PCM, sound pressure, biological effects or production availability.

Run `pnpm test:cov:signal-routing` for native/API/UI qualification and its complete
new-module coverage gate. `pnpm test:e2e:signal-routing-real` exercises the current
Next Studio entry point and a disposable real backend selected by
`FLUCTARA_E2E_BACKEND_ROOT`. The tests use installed Google Chrome with its sandbox
enabled. On Linux without a display, prefix them with
`xvfb-run --auto-servernum`. They use separate owned API ports and ordinary
listening allowances. Install the required browsers with
`pnpm exec playwright install --with-deps chromium chrome`.

## Measured native cost

Run `pnpm bench:signal-routing /absolute/new/owned/directory` to measure
the public player, native worklets, paused seek and bounded graph reads at both
sample rates with one and 64 scenes. Each workload has five warm-ups and twenty
fresh-context repetitions. Append `--baseline-ref <exact-40-character-commit>`
to compare the historical native owners with the current ones. A baseline
without a graph API records its read costs and connection counts as unavailable.

On the shared Samsung Intel i5-11600K host, Chrome 154.0.8037.57 produced these
row medians on 2026-10-08. Start includes native module loading and preparation;
the read column measures a batch of 100 reads rather than an individual read.

| Rate | Scenes | Start | Paused seek | 100 reads | Nodes after seek |
| --- | ---: | ---: | ---: | ---: | ---: |
| 44100 Hz | 1 | 9.3 ms | 0.5 ms | 2.3 ms | 12 |
| 44100 Hz | 64 | 42.5 ms | 12.1 ms | 24.9 ms | 108 |
| 48000 Hz | 1 | 20.8 ms | 0.7 ms | 3.0 ms | 12 |
| 48000 Hz | 64 | 35.9 ms | 10.9 ms | 19.0 ms | 108 |

Against commit `0ec788dc727461c0a2178fa97f8486919def0ca6`, start median differences
were +2.4, +15.7, +4.0 and +12.3 ms in table order; seek differences were +0.1,
+4.7, +0.2 and +3.9 ms. Both source versions used the same browser and native
workloads. Sequential shared-host observations do not isolate source overhead
or establish a production budget. These post-seek workloads each had one graph
page; native tests separately exercise multi-page and capped-edge graphs.

Rollback removes optional inspection and preview-route UI wiring while
preserving the editor, saved revisions, player, listening admission and exports.

## Discrete multichannel and somatic tactile output

When a listener plays audio on `/plans`, `/session`, `/studio`, or `/closedloop`,
the optional body-worn tactile stem (`25–80 Hz`, Linkwitz-Riley 4th-order `80 Hz`
low-pass, `25 Hz` high-pass, hard `≤ −12 dBFS` ceiling, `12 ms` ramps) supports
two non-mixing output configurations:

| Output configuration | Browser / hardware requirement | Sample-clock relation | Channel isolation |
| --- | --- | --- | --- |
| **Discrete multichannel (same clock)** | Live playback `AudioDestinationNode` reporting `maxChannelCount >= 4` (e.g. 4–8 ch USB audio interface) | Shared single `AudioContext` sample clock | Explicit `channelCountMode = "explicit"` and `channelInterpretation = "discrete"`; headphones and tactile occupy strictly disjoint stereo pairs (default `Ch 1–2` and `Ch 3–4`), never summing tactile energy into headphones |
| **Secondary audio device (`setSinkId`)** | Browser supporting `AudioContext.prototype.setSinkId` and a concrete non-default `audiooutput` sink | Independent secondary `AudioContext` bound to the dedicated transducer sink | Primary headphone `AudioContext` remains untouched |

Every playback route requires explicit completion of all four per-session
somatic contraindication checks before any oscillator is created, respects the
independent `data-tactile-output` accessibility axis (never coupling tactile
muting to visual reduced motion), resets the screen when parent playback stops,
and aborts in-flight secondary-sink selection if playback stops, screening is
withdrawn, or the route unmounts.

### Predicted route receipts vs measured PCM evidence

`discreteMultichannelRouteReceipt` records `evidenceBasis: "predicted_route_matrix"`
and computes `waveformProbe` from the exact diagonal headphone balance gains
(`diagonalBalanceGains(route.pan)`) applied inside `buildDiscreteMultichannelOutput`.
That receipt certifies the configured graph topology and expected attenuation
matrix; it does **not** claim physical acoustic measurement. Measured digital
channel separation and rendered gain parity are established separately by real
Chromium `OfflineAudioContext` PCM tests in `tests/e2e/multichannel-tactile.spec.ts`.

### Calibrated transducer profiles, single physiological-safety scale point and ISO vibration dose

`src/lib/tactile/transducer-profiles.ts` (re-exported by
`src/lib/tactile-stem.ts`) ships 17 primary-source vibroacoustic transducer
calibration profiles (`generic_bounded_25_80hz`, Woojer `Strap 4` / `Vest 4` /
`Mat`, SUBPAC `X1`, Dayton Audio `BST-1` / `TT25-8` / `TT25-16`, Clark
Synthesis `TST209` / `TST239` / `TST429`, ButtKicker `LFE` / `Mini LFE` /
`Gamer PLUS`, Sensiks Sensory Reality Pod, Razer `Freyja`, and Shokz `OpenRun
Pro 2` air+bone phase routing). Every manufacturer figure cites its primary
specification sheet; unpublished vendor figures remain explicitly `null` with
`provenance: "unknown"` and are never estimated.

Every profile shapes the signal strictly inside `[25, 80] Hz` (with an optional
passive `-3 dB` resonance-damping notch only for manufacturer-published in-band
resonances) strictly ahead of the single `outputGain` physiological-safety
scale point (`setSafetyScale`) and the hard `-12 dBFS` `WaveShaperNode`
ceiling. Reducing `safetyScale` or stopping (`0`) strictly scales vibration
downward and never adds vibration; no second actuation path is created.

The vibration dose is limited on the output itself. The ceiling feeds the
`fluctara-tactile-dose-v1` `AudioWorklet` (`public/tactile-dose-worklet.js`),
and only that node feeds the transducer: the secondary sink's destination, or
the tactile channels of the discrete merger. The worklet runs the Rust limiter
of the worklet engine (`fluctara_worklet_wasm_bg.wasm`). Each sample, with the
level, the safety scale and the ceiling applied, is weighted by ISO 2631-1
(`W_k`, `W_d`) or ISO 5349-1 (`W_h`) and counted. It is then scaled by a
monotonic cosine taper that never rises and reaches exact silence at the daily
exposure limit value. Because the count is taken before the taper, it is an
upper bound on the delivered dose, and counting stops once the stem is silent.

`createTactileDoseLimiter` verifies the worklet and the engine against the
runtime module manifest before it registers and compiles them. Tactile output
refuses to start without a running limiter. The discrete multichannel attach
requires one, created on the shared context. `setDoseTaperGain` caps the
limiter's gain and can only lower it further. An uncalibrated transducer is
judged against the digital proxy thresholds, which a caller may lower but
never raise. The authority label separates a digital proxy from a calibrated
transducer. The controller's status carries the limiter's last report, and a
profile switch that would count dose differently, such as Shokz `W_h` against
a whole-body `W_k` profile, needs a restart.
