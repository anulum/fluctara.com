# `runtime/personalization`

Pure-TypeScript contraindication classifier + recommendation ranker.
Consumed by `src/routes/app/personalization/+page.svelte` to produce
a single safety verdict and a confidence-ranked recommendation list
without a server round-trip.

## Public surface

| Export | Signature | Purpose |
| --- | --- | --- |
| `summariseContraindications` | `(raw) => ContraindicationSummary` | Normalise free-shape flags, classify each by severity (critical / caution / info), attach per-flag advice, produce a single `SafetyVerdict` (`'safe' \| 'caution' \| 'blocked'`). |
| `rankRecommendations` | `(raw) => RankedRecommendation[]` | Sort by confidence desc, clamp confidence to `[0, 1]`, attach `confidencePct = fraction · 100`. Ties break by name / id asc. |

## Severity classification

Keys in `CRITICAL_KEYS` produce `severity: 'critical'`, keys in
`CAUTION_KEYS` produce `severity: 'caution'`, anything else is
`'info'`.

Current `CRITICAL_KEYS` (hand-curated from the clinical
contraindication catalogue — update the server list first):

- `seizure_history`
- `epilepsy`
- `cardiac_pacemaker`
- `severe_arrhythmia`
- `pregnancy`
- `implanted_device`
- `active_psychosis`
- `acute_head_injury`

`CAUTION_KEYS`: migraine, tinnitus, anxiety_disorder, hypertension,
recent_surgery, medication_interactions.

## Safety verdict

```
if any critical flag is true    → 'blocked'
else if any caution flag true   → 'caution'
else                            → 'safe'
```

An info-only flag never downgrades the verdict. A summary with no
records at all returns `'safe'` (nothing to fail).

## Flag parsing

| Input | Flagged |
| --- | --- |
| `true` | yes |
| `false` | no |
| `'true'`, `'flagged'`, `'yes'` (case-insensitive) | yes |
| Any other string | no |
| Positive finite number | yes |
| `0`, negative number, NaN, Infinity | no |
| Anything else | no |

## Per-flag advice

`ADVICE_MAP` in `types.ts` carries short user-facing guidance for
every canonical critical + caution key. Unknown flagged keys fall
back to a generic "consult a clinician before training" message so
the UI never shows a bare severity badge.

## Recommendation parsing

Accepts `id`, `recommendation_id`, or `protocol_id` as the
identifier. `reason` falls back to `description`. `confidence` is
clamped to `[0, 1]`; anything outside that range is normalised (the
server is expected to return a well-formed fraction).

## Invariants

- `verdict === 'blocked'` iff any flag in `CRITICAL_KEYS` is truthy.
- `flaggedCount === criticalFlags.length + cautionFlags.length + infoFlags.length`.
- `rankRecommendations` drops entries with no id-equivalent field
  (no synthetic id generation — the data is malformed and the UI
  should surface that via the raw feed).
- Tie-break is deterministic: same confidence → same order every
  render.

## Tests

`__tests__/personalize.test.ts` — 21 tests. Coverage: 100 % lines /
100 % functions / 95.23 % branches.
