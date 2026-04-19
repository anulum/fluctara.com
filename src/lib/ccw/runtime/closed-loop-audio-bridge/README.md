# runtime/closed-loop-audio-bridge

Pure bridge between
[`runtime/closed-loop`](../closed-loop/) and the audio surface.

`runtime/closed-loop::simulateRules` evaluates a rule set against an
observed metric snapshot and returns a `SimulationOutcome` whose
`resolvedActions` map one action per metric. Nothing in that module
knows about Web Audio. This bridge closes the last leg of the
biometric feedback loop by translating each resolved action into a
concrete side-effect on an `AudioActionAdapter`.

```
simulateRules(rules, observed).resolvedActions
  ─► applyClosedLoopActions(resolvedActions, adapter, options)
     ─► adapter.setVolume / adapter.pause / adapter.requestScene
```

## Side-effect rulebook

| Action              | Side-effect  | Volume delta           | Other                         |
|---------------------|--------------|------------------------|-------------------------------|
| `deepen`            | `volume_up`  | `+deepenStep`          | Scene hint `"deepen"`         |
| `reduce_intensity`  | `volume_down`| `-reduceStep`          | —                             |
| `pause`             | `pause`      | unchanged              | `adapter.pause()`             |
| `maintain`          | `noop`       | unchanged              | skipped                       |
| `increase_frequency`| `noop`       | unchanged              | skipped                       |
| `decrease_frequency`| `noop`       | unchanged              | skipped                       |
| any other string    | `noop`       | unchanged              | skipped                       |

All volume writes are clamped to `[minVolume, maxVolume]`, then to
`[0, 1]`. When the computed target equals the current volume the
record is emitted as `noop` so the UI log can show "tried to deepen
but already at ceiling".

## Audio adapter

The bridge never imports `audioController` directly. Consumers pass
in an `AudioActionAdapter`:

```ts
interface AudioActionAdapter {
    getVolume(): number;
    setVolume(v: number): void;
    pause(): void;
    resume?(): void;
    requestScene?(label: string): void;
}
```

The production wiring on `/app/closedloop-dashboard` wraps
`audioController` (`getVolume`, `setVolume`, `pause` map 1:1;
`resume` and `requestScene` are optional). Tests use a plain object
with `vi.fn()` slots.

## Options

| Option              | Default | Purpose                                     |
|---------------------|---------|---------------------------------------------|
| `deepenStep`        | 0.05    | Volume delta on `deepen`                    |
| `reduceStep`        | 0.08    | Volume delta on `reduce_intensity`          |
| `minVolume`         | 0       | Lower clamp for master volume               |
| `maxVolume`         | 1       | Upper clamp                                 |
| `hintSceneOnDeepen` | `true`  | Call `adapter.requestScene("deepen")`       |
| `autoResume`        | `false` | Call `resume()` on ticks with no `pause`    |

Negative `deepenStep` / `reduceStep` are floored to zero. Non-finite
`getVolume()` reads are clamped to zero before the delta is applied.

## Return value

```ts
interface AudioBridgeResult {
    applied: AudioActionRecord[]; // side-effects that ran
    skipped: AudioActionRecord[]; // actions without an audio effect
}
```

Each `AudioActionRecord` carries the original action, the metric
that triggered it, the classified `sideEffect`, `volumeBefore /
volumeAfter`, and a human-readable `reason` for the dashboard log.

## Tests

`__tests__/bridge.test.ts` covers:

- Every action branch (`deepen`, `reduce_intensity`, `pause`,
  hold-class, unknown)
- `maxVolume` ceiling, `minVolume` floor, custom bounds
- Scene hint toggle + adapters without `requestScene`
- `autoResume` — on when no pause, off when paused, absent
  `resume` fn handled silently
- Option clamping (negative steps, out-of-range min/max)
- Non-finite `getVolume` → 0
- Multi-metric ticks: applied + skipped records in iteration order
