# `runtime/sleep-stats`

Pure-TypeScript statistics over an array of `SleepSession` records.
Consumed by `src/routes/app/sleep/+page.svelte` to render the Stats
tab without a server round-trip.

## Public surface

| Export | Signature | Purpose |
| --- | --- | --- |
| `sleepDebt` | `(sessions, targetHoursPerNight?) => SleepDebt` | Aggregated hours-logged vs. nightly target; reports `debtHours` OR `surplusHours` (mutually exclusive), plus `nightsCounted`. |
| `regularityScore` | `(sessions) => RegularityScore` | Circular standard deviation (Mardia formula) of bed- and wake-times so a schedule oscillating around midnight (23:50 ↔ 00:10) reads as a 0.2 h spread, not 11.7 h. Returns a 0–100 score. |
| `stageDistribution` | `(sessions) => StageDistribution` | Aggregates `stageMinutes` across sessions; per-stage fractions and a `withinRecommendedRange` flag using the 2015 NSF consensus band table. |

## Types

See `types.ts` for `SleepSession`, `SleepDebt`, `RegularityScore`,
`StageDistribution`, and `HEALTHY_STAGE_FRACTIONS` (healthy adult
eyes-closed resting bands).

## Algorithms

### Circular standard deviation

For a set of times θ<sub>i</sub> (in hours on a 24-h ring mapped to
radians via θ = 2π·h/24):

```
r = (1/N) · |Σ exp(iθ)| = (1/N)·√((Σ sin θ)² + (Σ cos θ)²)
σ_rad = √(-2 ln r)          # Mardia 1972 / Fisher 1993
σ_h   = (σ_rad / 2π) · 24
```

When `r ≥ 1` (all samples identical) σ is clamped to 0.

### Debt / surplus

```
delta = targetHoursPerNight · nights − totalHoursLogged
debtHours    = max(0,  delta)
surplusHours = max(0, -delta)
```

## Performance

Measured on Node 22 / v8 in `benchmarks/runtime-modules.bench.ts`
over a 14-session fixture (results in
`benchmarks/results/runtime-modules-2026-04-18.json`):

| Kernel | Mean | p99 | hz |
| --- | --- | --- | --- |
| `sleepDebt` | 9.2 µs | 17 µs | 109 k |
| `regularityScore` | 20 µs | 43 µs | 49 k |
| `stageDistribution` | 2.9 µs | 10 µs | 341 k |

At these sizes the pure-TS path is measurably faster than a JS↔WASM
boundary cross, so pure-TS sits at the top of the Multi-Language
Accel Chain. A Rust path is scaffolded in the session follow-up list
for the case where `regularityScore` is called over a year-of-nights
(N ≥ 365).

## Invariants

- Sessions where `Date.parse(endedAt) ≤ Date.parse(startedAt)` or
  either timestamp is unparseable are dropped.
- `stageDistribution` ignores non-finite / negative stage entries.
- `regularityScore` on an empty set returns `{ samples: 0, …, score: 0 }`.
- `sleepDebt` on an empty set returns `{ debtHours: 0, surplusHours: 0, … }`.

## Tests

`__tests__/stats.test.ts` — 15 tests. Coverage: 100 % lines / 100 %
functions / ~97 % branches (v8 instrumentation artefact on ternary
sub-paths whose logical branches are already exercised).
