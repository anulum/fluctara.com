# `runtime/hrv-audio-link`

Pure-TypeScript cross-modal coupling between the HRV coherence
stream and the audio runtime. Sibling of `breath-audio-link` —
same pattern, different input modality. Used by biofeedback flows
that want to drive audio amplitude / layer richness directly from
the user's heart-rate-variability coherence score.

## Public surface

| Export | Signature | Purpose |
| --- | --- | --- |
| `coherenceToModulation` | `(smoothedCoherence, options?) => HrvAudioModulation` | Stateless mapping from a coherence score `[0, 10]` to amplitude scale, layer richness, zone label, and a `recommendDeepen` flag. |
| `HrvAudioSmoother` | `new HrvAudioSmoother(options?)` → `.update() / .current() / .reset()` | Stateful EMA smoother — each `update(sample)` feeds a new raw coherence reading and returns the smoothed modulation snapshot. |
| `playSeries` | `(samples, options?) => HrvAudioModulation` | Convenience wrapper for offline replay / tests: pipe an entire sample list through a fresh smoother and return the final modulation. |

## Zone thresholds (HeartMath convention)

| Coherence | Zone |
| --- | --- |
| `< 1.5` | low |
| `1.5 – 3.5` | medium |
| `3.5 – 6.0` | high |
| `≥ 6.0` | very_high |

`recommendDeepen` flips to `true` at coherence ≥ 4.0, matching the
point in the HeartMath scale where users are typically deep enough
to benefit from a lower-band scene switch.

## Amplitude interpolation

```
layerRichness  = clamp(coherence, 0, 10) / 10
amplitudeScale = min + (max − min) · layerRichness
```

Defaults: `min = 0.5`, `max = 1.15` (slight boost above 1.0 so a
very-high-coherence user hears a noticeably richer mix). Custom
bounds are accepted; `max < min` clamps up to `min` so the output
is always monotonic.

## EMA smoothing

```
ema ← α · raw + (1 − α) · ema
```

Default `α = 0.3` — about four samples of memory at 1 Hz update.
`α = 0` → first-sample-sticky (the most recent raw sample becomes
the new EMA via the null-check branch). `α = 1` → track samples
one-for-one (no smoothing).

Non-finite `coherence` values are coerced to 0 before feeding the
EMA so a dropped packet cannot corrupt the envelope.

## Invariants

- `amplitudeScale ∈ [min, max]` (monotonic with coherence).
- `layerRichness ∈ [0, 1]`.
- `zone` transitions are left-edge inclusive at each threshold.
- `current()` returns the floor modulation before any `update()`.
- `reset()` restores the smoother to the pre-update state.

## Tests

`__tests__/link.test.ts` — 24 tests. Coverage: 100 % stmts /
100 % branches / 100 % functions / 100 % lines.
