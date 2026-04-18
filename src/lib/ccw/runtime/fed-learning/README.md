# `runtime/fed-learning`

Pure-TypeScript client-side preview of the federated-learning
aggregator. Consumed by `src/routes/app/federated/+page.svelte` to
show users what their update will contribute to the global protocol
before it leaves the device.

## Public surface

| Export | Signature | Purpose |
| --- | --- | --- |
| `fedAvg` | `(updates) => ConsensusWeights` | McMahan et al. 2017 weighted averaging. Each client's update is weighted by its submitted `weight` (defaults to 1); per-key weight is normalised so clients missing a parameter do not corrupt the mean. |
| `convergenceMetric` | `(a, b) => ConvergenceMetric` | L2 distance, max \|Δ\|, and per-parameter deltas between two consensus weight sets. Missing keys on either side count as zero so additions / removals surface as deltas rather than errors. |
| `privacyBudget` | `(ε?, sensitivity?, rounds?) => PrivacyBudget` | Laplace-mechanism scale `b = sensitivity / ε`, expected noise magnitude, and per-round budget under parallel composition. ε ≤ 0 → infinite budget (no privacy). |
| `contributionFraction` | `(update, updates) => number` | A single client's share of the total weight. |

## Types + defaults

`ClientUpdate`, `ConsensusWeights`, `ConvergenceMetric`,
`PrivacyBudget`. Default DP hyper-parameters:
`DEFAULT_SENSITIVITY = 1.0`, `DEFAULT_EPSILON = 1.0` — matches the
server aggregator's `weight_cap = 1.0` envelope.

## FedAvg

```
for each key k:
    weightedSum[k] = Σ   w_client · update_client.params[k]
    weightTotal[k] = Σ   w_client  (only when update_client has key k)
    global[k]      = weightedSum[k] / weightTotal[k]
```

Clients with `weight ≤ 0` or non-finite weight are dropped silently.
Parameter values that are non-finite are dropped for that key but
the client still contributes to every other key.

## Laplace-mechanism privacy

```
b = sensitivity / ε                 # noise scale
E|X| = b   for X ~ Laplace(0, b)
perRoundBudget = ε / rounds          # parallel composition
```

Edge cases:
- `ε ≤ 0` → returns `{ epsilon: Infinity, noiseScale: 0 }` (no privacy)
- `sensitivity < 0` → clamps to 0
- `rounds ≤ 0` → treated as 1

## Convergence

```
delta[k]    = global_new[k] − global_old[k]
l2Distance  = √(Σ delta[k]²)
maxDelta    = max(|delta[k]|)
```

## Performance

Pure-TS at the client call sizes (≤ 3 clients per round) is
microsecond-scale. Detailed benchmarks land alongside the other
runtime kernels in `benchmarks/runtime-modules.bench.ts` when the
next bench pass is run.

## Invariants

- Empty updates → `{ parameters: {}, totalWeight: 0, participants: 0, protocol_id: 'global' }`
- `contributionFraction` returns 0 for empty update lists or zero-weight submitters.
- `convergenceMetric(a, a) = { l2Distance: 0, maxDelta: 0, perParameter: {...all zero} }`.

## Tests

`__tests__/consensus.test.ts` — 21 tests. Coverage: 100 % lines /
100 % functions / ~98 % branches.
