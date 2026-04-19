# `runtime/alert-triage`

Pure-TypeScript severity classifier, priority ranker, and digest
aggregator for the heterogeneous alert feed (device runtime + space
weather + biometrics). Consumed by `src/routes/app/alerts/+page.svelte`
to turn raw alert objects into a priority-ranked view without a
server round-trip.

## Public surface

| Export | Signature | Purpose |
| --- | --- | --- |
| `triageAlerts` | `(alerts, now?) => TriagedAlert[]` | Classify + score every alert. Output sorted descending by `priorityScore`. |
| `summariseAlerts` | `(alerts, windowMinutes?, now?) => AlertDigest` | Severity histogram, per-source counts (with critical subtotal), rate-in-window, most-recent pointer. |
| `normaliseAlertRecord` | `(raw) => AlertRecord \| null` | Coerce a legacy envelope (`alert_id` / `title` / `category` / `created_at` / `dismissed`) into the canonical `AlertRecord`. |

## Types

`AlertRecord` is the input contract; `TriagedAlert` adds classification
+ `priorityScore` + `ageMinutes`; `AlertDigest` is the roll-up.
`SEVERITY_WEIGHT` and `PRIORITY_DECAY_MINUTES` are the tunable
constants behind the scoring formula.

## Scoring

```
severity = explicit  if in {info, warn, critical}
         | 'critical' if message/source matches critical keywords
         | 'warn'     if message/source matches warn keywords
         | 'info'     otherwise

ageMinutes = max(0, (now − Date.parse(timestamp)) / 60_000)

decay  = (ageMinutes defined)
       ? 0.5 ^ (ageMinutes / PRIORITY_DECAY_MINUTES)   # 6-hour half-life
       : 1

ackFactor = acknowledged ? 0.3 : 1

priorityScore = clamp(0, 100, SEVERITY_WEIGHT[severity] · decay · ackFactor)
```

The six-hour decay matches the user expectation that a minute-old
critical alert is materially more urgent than one from yesterday;
the ack factor keeps dismissed items in the digest but ranked below
live peers so nothing is silently hidden.

## Keyword cues (severity inference)

`CRITICAL_KEYWORDS`: critical, severe, fatal, emergency, danger,
red alert, arrhythmia, disconnected, failed, offline.
`WARN_KEYWORDS`: warn, warning, elevated, low battery, weak,
degraded, unstable, dropped, caution, advisory.

Match is case-insensitive over `message + source`.

## Performance

Measured on Node 22 / v8 in `benchmarks/runtime-modules.bench.ts`
over a 32-alert fixture:

| Kernel | Mean | p99 | hz |
| --- | --- | --- | --- |
| `triageAlerts` | 22 µs | 47 µs | 46 k |
| `summariseAlerts` | 23 µs | 49 µs | 44 k |

## Invariants

- Empty input returns all-zero digest + empty `bySource`.
- `mostRecent` points at the lowest-age alert (undefined when no
  alert has a parseable `timestamp`).
- `ratePerHour = 0` when `windowMinutes = 0` (no division by zero).
- Records missing `id` are rejected by `normaliseAlertRecord`.
- Source bucketing is deterministic: count desc, critical subtotal
  desc, name asc.

## Tests

`__tests__/triage.test.ts` — 23 tests. Coverage: 100 % stmts / 100 %
lines / 100 % functions / 97 % branches.
