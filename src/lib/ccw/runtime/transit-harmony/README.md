# `runtime/transit-harmony`

Pure-TypeScript aspect classifier and weighted harmony scorer for
the CGP transit feed. Consumed by `src/routes/app/cgp/+page.svelte`
to add a Harmony Digest panel without a server round-trip.

## Public surface

| Export | Signature | Purpose |
| --- | --- | --- |
| `classifyTransit` | `(raw, index) => ClassifiedTransit \| null` | Normalise one transit: resolve planet aliases, classify aspect, derive a 0–1 strength from `orb` (8° cap) or an explicit `strength`. Returns `null` when no planet can be named. |
| `buildHarmonyDigest` | `(transits) => HarmonyDigest` | Class histogram, strength-weighted 0–100 harmony score, per-planet counts with harmonious / tense subtotals, tightest-orb "strongest" transit, suggested entrainment band (alpha / theta / beta·focus) via the CGP cutoffs. |
| `normaliseTransit` | `(raw) => TransitRecord` | Coerce a snake_case envelope into the canonical `TransitRecord`; camelCase wins on collision. |

## Aspect classification

`ASPECT_CLASSIFICATION` in `types.ts` covers the ten canonical
astrological aspects:

| Aspect | Class |
| --- | --- |
| conjunction | neutral |
| opposition | tense |
| trine | harmonious |
| square | tense |
| sextile | harmonious |
| quintile | harmonious |
| semisextile | neutral |
| quincunx | tense |
| semisquare | tense |
| sesquiquadrate | tense |

Unknown aspects fall back to `neutral`.

## Strength

```
if strength explicitly set  → clamp(0, 1, strength)
else if orb defined:
    if |orb| ≥ 8°           → 0
    else                    → 1 − |orb| / 8
else                        → 0.5   # unknown tightness, mid prior
```

## Weighted harmony score

```
weightedHarmony = Σ strength · (1 if harmonious else 0.5 if neutral else 0)
weightedTotal   = Σ strength
harmonyScore    = (weightedHarmony / weightedTotal) · 100
```

## Suggested band

```
harmonyScore ≥ 75 → alpha         8–12 Hz
harmonyScore ≥ 50 → theta         4–8 Hz
harmonyScore < 50 → beta / focus  12–30 Hz
```

Cutoffs match the existing /app/cgp cosmic-entrainment selector so
runtime output and UI copy stay in sync.

## Performance

Measured on Node 22 / v8 over 16 transits:

| Kernel | Mean | p99 | hz |
| --- | --- | --- | --- |
| `buildHarmonyDigest` | 6.4 µs | 20 µs | 157 k |

## Invariants

- Empty input returns zeroed digest + beta-focus band.
- Transits with no planet and no id are silently dropped.
- Per-planet list sorted by occurrences desc, planet name asc.
- `strongest` is the lowest-orb (= highest strength) transit.

## Tests

`__tests__/harmony.test.ts` — 30 tests. Coverage: 100 % lines /
100 % functions / ~95 % branches.
