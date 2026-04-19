# FLUCTARA.COM — Audio Pipeline Map

Living reference for every audio layer, who feeds it, how the pieces
interconnect, what the user can engage / disengage, and where the
Rust / WASM paths sit. Updated 2026-04-18.

## 1. Layer overview (top-to-bottom)

```
UI pages  ─────────────────────────────────────────────────────────
  /app/player, /app/audio, /app/av-studio, /app/immersive, /app/breathpacer,
  /app/cgp (cosmic entrainment), /app/lazarus, /app/xr, /app/somatic,
  /app/crossmodal, /app/chakra-system, /app/cymatics, /app/ssgf

Runtime (reactive, Svelte 5) ─────────────────────────────────────
  src/lib/ccw/runtime/
    ├── audio/            <-- plan / scene / timeline / crossfade / phase-sync
    ├── session/          <-- top-level session runtime (biometrics, player)
    ├── breath/           <-- breath-pacer driver
    ├── chakra/           <-- chakra-state driver (feeds frequency mapping)
    ├── crossmodal/       <-- audio↔haptic↔visual cross-mapping
    ├── haptic/           <-- body haptic channel
    ├── kuramoto/         <-- coupled-oscillator network for ensemble sync
    └── presets/          <-- preset library

Low-level audio ──────────────────────────────────────────────────
  src/lib/audio/
    ├── compute-backend.ts  <-- TS | WASM fade + phase + median + kuramoto selector
    ├── generators.ts       <-- pure-TS sine + Paul Kellett pink + brown
    ├── controller.ts       <-- Web Audio graph + WASM fallback wiring
    └── multichannel-engine.ts <-- oscillator / binaural pair / soundscape / spatial

Rust / WASM ──────────────────────────────────────────────────────
  static/wasm/fluctara_wasm.{js,d.ts,_bg.wasm}
    ├── free fns: fade_linear / fade_raised_cosine / fade_logarithmic /
    │             fade_hold / phase_wrap / phase_delta / median_f64 /
    │             kuramoto_order_parameter / kuramoto_mean_phase
    └── WasmAudioEngine class (stateful):
          generate_binaural(carrier, beat, amp, N) -> interleaved stereo
          generate_isochronic(carrier, pulse, amp, duty, N) -> mono
          generate_solfeggio(freq, amp, N) -> mono
          generate_noise("white"|"pink"|"brown"|"blue"|"violet", amp, N) -> mono
          reset_noise()
```

## 2. Data flow (who feeds what)

### 2.1 Session plan path

```
SessionPlan (session-plans.ts)           <-- preset / user choice / protocol gen
    │
    ▼
audio-runtime.svelte.ts ─┬── timeline.ts      (scene at elapsed time)
                         ├── scene.ts         (validate body + shorthand factory)
                         ├── crossfade.ts     (via compute-backend)
                         ├── phase-sync.ts    (via compute-backend)
                         │
                         ▼
                 audioController  ──┬── WASM binaural / isochronic (direct)
                                    ├── WASM solfeggio / noise (if engine up)
                                    └── pure-TS generators.ts (fallback)
                                         │
                                         ▼
                             Web Audio API (AudioContext / BufferSource / Gain / Analyser)
```

### 2.2 Multichannel engine path (av-studio / immersive)

```
/app/av-studio, /app/immersive
    │  createOscillator / createBinauralBeat / createLayeredSoundscape
    ▼
multichannel-engine.ts
    │  → Web Audio OscillatorNode (native), PannerNode (HRTF), GainNode, AnalyserNode
    ▼
AudioContext output
```

Native `OscillatorNode` is hardware-accelerated by the browser; it is
NOT routed through generators.ts / WASM. This is deliberate — for live
oscillators the browser's DSP path is faster than round-tripping via
a WASM buffer fill.

### 2.3 Cross-modal routing

```
Biometric feed (biometrics / devices / breath)
    │
    ▼
crossmodal-runtime ── audio gain / beat modulation
    │                haptic channel (haptic-runtime)
    │                visual channel (chakra-state + cymatics)
    ▼
downstream layers above
```

### 2.4 Compute-backend selector routing

Anything calling into `compute-backend.ts` goes through one
dispatcher:

```
fadeLinear / fadeRaisedCosine / fadeLogarithmic / fadeHold
phaseWrap / phaseDelta / median
kuramotoOrderParameter / kuramotoMeanPhase
    │
    ▼
if backend === 'wasm' && wasm is loaded  →  WASM free fn
else                                     →  pure-TS fallback
```

The runtime defaults to `'ts'`. `setComputeBackend('wasm', helpers)`
flips to WASM once `static/wasm/fluctara_wasm.js` has been `await
init(...)`-ed at app boot. Benchmarks in
`benchmarks/compute-backend.bench.ts` measure both tiers.

## 3. Scene types and user switches

Scene bodies (`src/lib/ccw/runtime/audio/types.ts`):

| Type | Fields | Range | Generator |
| --- | --- | --- | --- |
| `binaural` | carrierHz, beatHz, amplitude | 20–20k / 0.1–100 / 0–1 | WASM `generate_binaural` |
| `isochronic` | carrierHz, pulseHz, amplitude, dutyCycle | 20–20k / 0.1–100 / 0–1 / (0, 1) | WASM `generate_isochronic` |
| `solfeggio` | frequencyHz, amplitude | 20–2k / 0–1 | WASM `generate_solfeggio` + TS fallback |
| `noise` | color=white\|pink\|brown, amplitude | — / 0–1 | WASM `generate_noise` + TS fallback |
| `silence` | — | — | `audioController.stop()` |

### User engage / disengage

`audio-runtime.svelte.ts` exposes:

```ts
audio.sceneTypes              // readonly list of the five types
audio.enabledSceneTypes       // Record<SceneType, boolean>
audio.setSceneTypeEnabled(t, on)
audio.toggleSceneType(t) -> boolean
```

A disabled type falls through to silence WITHOUT halting the
timeline — elapsed time continues to advance, phase-sync still
corrects, the scene just renders as `audioController.stop()`.

Wired as UI toggles on:
- `/app/audio` — scene-layer chip row (line ~314)
- `/app/player` — scene-layer chip row (added 2026-04-18)

## 4. Triggers and feedback loops

1. **Requestanimationframe tick** — `tick()` in
   `audio-runtime.svelte.ts` fires once per frame, recomputes
   `position`, applies crossfade gain to the controller, and calls
   `renderScene()` only on scene-boundary crossings.
2. **Peer phase frame** — `reportPeerPhase(frame)` writes into a
   `peerFrames[]` buffer; `computePhaseCorrection()` returns a
   drift-correction delta that is folded into `phaseCorrectionMs`
   so the next `elapsedMs()` reads the corrected value.
3. **Biometric trigger (breath-pacer, HRV)** — `breath-runtime`
   drives a target breath frequency; the session runtime can use
   that to modulate amplitude or beat via `audioController.setVolume`
   or by switching scenes.
4. **Closed-loop rules** — `/app/closedloop-dashboard` rule set →
   `runtime/closed-loop` simulator → server → action
   (`increase_frequency`, `deepen`, `maintain`, `reduce_intensity`,
   `pause`). When wired end-to-end this becomes the biometric
   feedback loop that closes the loop around the audio output.

## 5. Parameter control

| Parameter | Runtime control | User control | Auto |
| --- | --- | --- | --- |
| Master volume | `audio.setVolume(v)` | `/app/player` slider, `/app/audio` volume | Crossfade `applyCrossfadeGain` blends it across scene boundaries |
| Scene enable | `audio.toggleSceneType(t)` | `/app/player`, `/app/audio` chip toggles | — |
| Output device | `audioController.setOutputDevice(id)` | `/app/devices` device picker | — |
| Carrier / beat | Scene body on the plan | Preset selection, protocol-gen | — |
| Noise colour | `NoiseScene.color` | Scene on the plan | — |
| Crossfade curve | `Scene.transitionCurve` | Scene on the plan | — |
| Phase correction | — | — | `computePhaseCorrection` every peer frame |

## 6. Current Rust / WASM coverage

✓ = Rust path shipped. TS = pure-TS only.

| Helper | Rust | TS | Notes |
| --- | --- | --- | --- |
| fade_linear / raised_cosine / logarithmic / hold | ✓ | ✓ | compute-backend selector |
| phase_wrap / phase_delta | ✓ | ✓ | compute-backend selector |
| median_f64 | ✓ | ✓ | compute-backend selector |
| kuramoto_order_parameter / mean_phase | ✓ | ✓ | compute-backend selector |
| generate_binaural | ✓ | — | controller-only, WASM is the only path |
| generate_isochronic | ✓ | — | controller-only, WASM is the only path |
| generate_solfeggio | ✓ | ✓ | controller selects at runtime |
| generate_noise | ✓ | ✓ | controller selects at runtime |
| Paul Kellett pink filter (per-sample) | ✓ (in engine) | ✓ | WASM route preserves filter state across blocks |
| Web Audio OscillatorNode | — | Native | Browser's DSP is faster than round-trip via WASM buffer |

## 7. Open follow-ups

- Scene-type toggle propagation into the multichannel-engine side
  (currently the toggles only affect `audioController` scenes).
- Rust-path exposure for the **runtime/*** compute helpers
  (circular σ, priority decay, spectral entropy, harmony weighted
  score). Measured pure-TS cost at production N (≤32 items) sits
  below the 200–500 ns JS↔WASM boundary cost — tracked in the
  2026-04-18 session log under Next Steps.
- A single benchmark harness comparing WASM vs pure-TS solfeggio /
  noise generators so the "WASM-is-faster" assumption for sample-
  rate generators is backed by measurement.
- Cross-modal feedback loop: wire the closed-loop rule actions
  (`deepen`, `reduce_intensity`, `pause`) into `audio-runtime`
  scene-volume / scene-switch automatically when the server
  reports a matching rule fire.
