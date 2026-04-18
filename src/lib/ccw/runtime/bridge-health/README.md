# `runtime/bridge-health`

Pure-TypeScript composite scoring + fleet digest for the
`devicesRuntime.bridgeDevices` feed. Consumed by
`src/routes/app/hardware/+page.svelte` to turn a flat device list
into a ranked "what's wrong right now" view.

## Public surface

| Export | Signature | Purpose |
| --- | --- | --- |
| `assessBridge` | `(record, now?) => BridgeHealthAssessment` | Score one bridge on a 0–100 scale using connection + battery + RSSI + recency; return the status label, human-readable warnings, and the parsed `ageMinutes`. |
| `summariseBridgeHealth` | `(records, now?) => BridgeHealthDigest` | Fleet-wide digest: status counts, average score, worst bridge, and a per-type breakdown sorted by size. |

## Scoring weights (`SCORE_WEIGHTS`)

Total 100 points, distributed as:

| Component | Points | Formula |
| --- | --- | --- |
| Connection | 40 | all-or-nothing; disconnected → 0 everywhere downstream too |
| Battery | 20 | ≤ 5 % → 0 + critical flag, ≤ 20 % → 10 + low flag, else linear |
| RSSI | 20 | ≥ −60 dBm → 20, linear to 0 at −80 dBm, weaker → 0 + weak flag |
| Recency | 20 | > 5 min (`STALE_MINUTES`) → 0 + stale flag, else linear |

Final score is clamped into `[0, 100]`.

## Status thresholds (`HEALTH_THRESHOLDS`)

| Status | Condition |
| --- | --- |
| offline | not connected |
| healthy | connected and score ≥ 75 |
| degraded | connected and score ≥ 50 |
| critical | connected and score < 50 |

## Fleet digest

- `worst` points at the lowest-score bridge (offline beats
  connected-but-low because its score is smaller).
- `byType` groups by `record.type` (or `'unknown'`) and sorts by
  fleet count desc, type name asc.
- `avgScore` is the arithmetic mean over every assessment.

## Performance

Measured on Node 22 / v8 over 8 bridges:

| Kernel | Mean | p99 | hz |
| --- | --- | --- | --- |
| `summariseBridgeHealth` | 3.6 µs | 12 µs | 275 k |

## Invariants

- Non-finite battery / RSSI / last_seen values earn zero points in
  that slot but do not block the rest of the assessment.
- `ageMinutes` is only set when `last_seen` is a finite number.
- Empty input returns an all-zero digest with `worst = undefined`.

## Tests

`__tests__/health.test.ts` — 17 tests. Coverage: 100 % lines /
100 % functions / ~97 % branches.
