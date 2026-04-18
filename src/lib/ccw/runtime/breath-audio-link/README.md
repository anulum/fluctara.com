# `runtime/breath-audio-link`

Pure-TypeScript cross-modal coupling between the breath pacer and
the audio runtime. Given a `BreathPosition` + `BreathPattern` it
produces a `BreathAudioModulation` snapshot that the caller
applies to its audio runtime. Consumed by
`src/routes/app/breathpacer/+page.svelte`; shape is compatible
with any audio facade that accepts amplitude multipliers + beat
frequency hints.

## Public surface

| Export | Signature | Purpose |
| --- | --- | --- |
| `breathToAudio` | `(position, pattern, options?) => BreathAudioModulation` | Amplitude envelope + optional beat hint + depth recommendation + phase pass-through for the current breath tick. |
| `cycleMeanAmplitude` | `(pattern, options?) => number` | Single RMS-like scalar representing the average boost a pattern would produce over one cycle. Useful for pattern-picker previews. |

## Amplitude envelope (per phase)

| Phase | Schedule |
| --- | --- |
| `inhale` | Raised-cosine climb from `minAmplitude` → `maxAmplitude` |
| `hold_in` | Flat at `maxAmplitude` |
| `exhale` | Raised-cosine descent from `maxAmplitude` → `minAmplitude` |
| `hold_out` | Flat at `minAmplitude` |

Raised-cosine (equal-power) matches the crossfade curve in
`runtime/audio/crossfade`, so the volume envelope blends without
clicks at phase boundaries.

## Beat hint (coherent coupling)

With `coherentCoupling: true` (default), `beatHintHz = 1 /
cycleDurationSec`. A 6 bpm pattern (10 s cycle) → 0.1 Hz hint. A
caller can snap its active scene's `beatHz` to this value when it
matches a supported entrainment band, or ignore it.

With `coherentCoupling: false`, `beatHintHz` is always undefined.

## Depth recommendation

| Breath rate | Recommendation |
| --- | --- |
| ≤ 8 bpm | `deep` |
| 8 – 14 bpm | `medium` |
| ≥ 14 bpm | `light` |
| cycleDurationSec ≤ 0 (no data yet) | `medium` |

## Options

| Option | Default | Effect |
| --- | --- | --- |
| `minAmplitude` | `0.5` | Floor for the envelope. Clamped to `[0, 1]`. |
| `maxAmplitude` | `1.0` | Ceiling. If below `minAmplitude`, lifted to `minAmplitude`. |
| `coherentCoupling` | `true` | Emit `beatHintHz`. |

## Invariants

- Output `amplitudeScale` is always in `[0, 1]`.
- `phaseProgress` values outside `[0, 1]` are clamped inside the
  envelope so tick jitter never produces glitchy volumes.
- `cycleMeanAmplitude` returns the midpoint `(low + high) / 2` when
  every phase duration is zero or negative — the pattern is
  degenerate but the preview UI still reads a plausible value.
- No Web Audio or Svelte dependency; the module is safe inside a
  Web Worker.

## Tests

`__tests__/link.test.ts` — 24 tests. Coverage: 100 % lines /
100 % functions / 97.22 % branches (the one uncovered branch is
an unreachable defensive `Number.isFinite` guard).
