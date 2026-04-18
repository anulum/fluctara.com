# `runtime/closed-loop`

Pure-TypeScript lint + simulation for the closed-loop engine's
adaptation-rule set. Consumed by
`src/routes/app/closedloop-dashboard/+page.svelte` so users can
preview what will happen before shipping a rule set to the
real-time engine.

## Public surface

| Export | Signature | Purpose |
| --- | --- | --- |
| `validateRules` | `(rules, expectedMetrics?) => RuleLint[]` | Static lint: exact duplicates (info), contradictions on same metric/threshold (warn), non-finite thresholds / missing metric or action (error), coverage gaps against an expected metric list (info). |
| `simulateRules` | `(rules, observed) => SimulationOutcome` | Fire every matching rule against an observed metric snapshot; resolve one winning action per metric; report uncovered metrics. |

## Rule grammar

```ts
interface AdaptationRule {
    metric: 'hrv_rmssd' | 'eeg_alpha' | … | string;
    threshold: number;
    action:    'increase_frequency' | 'deepen' | … | string;
    comparator?: '>=' | '<=' | '==';  // default '>='
}
```

The `(string & {})` branch lets downstream projects pass custom
metric / action identifiers without extending the runtime.

## Conflict detection

Two rules are considered contradictory when they share
`(metric, threshold, comparator)` but their `ACTION_DIRECTION`
differs — i.e. one pushes the metric up while the other pushes it
down. Custom actions without a known direction are never flagged as
contradictions (only as duplicates when the action string matches).

`ACTION_DIRECTION`:
| Action | Direction |
| --- | --- |
| increase_frequency | up |
| deepen | up |
| decrease_frequency | down |
| reduce_intensity | down |
| pause | down |
| maintain | hold |

## Simulation tiebreak

When multiple rules fire for the same metric:

1. Rule whose threshold is **tightest** (closest to `observed`) wins.
2. On a tightness tie, the **earliest rule index** wins.

"Tighter" is chosen so specific rules outrank broad ones in the
canonical case:

```
rules: [
    { hrv_rmssd >= 30, maintain },
    { hrv_rmssd >= 50, deepen }
]
observed: { hrv_rmssd: 60 }
→ deepen
```

## Comparators

- `>=` (default): fires when `observed ≥ threshold`
- `<=`: fires when `observed ≤ threshold`
- `==`: fires on exact equality

## Invariants

- Rules whose metric is missing from the observed snapshot are
  skipped silently.
- Rules with non-finite observed values are skipped silently.
- Empty observed snapshot returns `{ fired: [], resolvedActions: {}, uncovered: [] }`.
- `uncovered` lists observed metrics with no resolved action,
  not all possible metrics.

## Tests

`__tests__/controller.test.ts` — 19 tests. Coverage: 100 % stmts /
100 % branches / 100 % functions / 100 % lines (only runtime module
that hits 100 % across every axis under v8).
