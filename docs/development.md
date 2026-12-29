<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Development and verification notes
-->

# Development and verification notes

Details behind the verification commands in the [README](../README.md#verification).

`test:cov` runs every coverage suite in order through `scripts/run-suites.mjs`. A
failing suite does not stop the later ones; the run fails at the end and names
every failed suite, so one red suite cannot hide another. Each suite keeps its own
thresholds. `pnpm suites:test` proves the runner. A suite below 100 % holds the
total its last green CI run measured; that floor only ever rises, toward 100 %.
Node's test runner reads a coverage threshold as a whole percentage (it accepts
84.88 % against `--test-coverage-branches=84.9`), so a `node --test` suite below
100 % holds its measured total rounded down to a whole percent.

Within one ambient playback generation, audio and progress advance by the
actual block length even if the context clock repeats or moves backwards.
Forward gaps still skip elapsed content. An arm request behind the render
clock or pointing to consumed content reports `late`. A new generation
resets the clock and progress schedule so playback can start elsewhere.

The native ambient fixtures (`tests/ambient/native-packets.json`, `native-stream.bin`) are
real packets the backend renders through `tests/ambient/build-fixtures.py`, and the vagal
golden samples (`src/lib/fixtures/vagal-rhythm-golden.json`) are the backend vagal renderer's
raw output from the same generator (`--vagal-golden`), as are the digests of each noise colour's
first quantum (`tests/ambient/noise-digests.json`, `--noise-digests`). Rendering is
deterministic, so `pnpm ambient:fixtures` renders them again with the backend checkout's
interpreter (`FLUCTARA_E2E_BACKEND_ROOT`, default `../FLUCTARA`; CI uses its pinned revision)
and fails on any byte difference; `--write` replaces them after a deliberate engine change.
`pnpm ambient:fixtures:test` proves the check.

Python, Rust and the app use the same actuation intent and its compiled intervention.
Edit the examples in the backend only. The app's contract test compares the local
copy with that source byte for byte, including the digest that links the intervention
to its intent. After a deliberate contract change, refresh and check the copy from
the app root with the matching backend checkout.

```bash
cp "${FLUCTARA_E2E_BACKEND_ROOT:-../FLUCTARA}/tests/fixtures/actuation_contract_v1_examples.json" \
  src/lib/fixtures/actuation-contract-v1-examples.json
pnpm exec vitest run --project jsdom src/lib/actuation-contract.test.ts
```

`public/robots.txt` lets every agent fetch the app, so its noindex directives are
read, and refuses the whole app to the named AI training crawlers and to the IETF
`__usage_ai-training` preference. `pnpm robots:test` keeps that policy in CI.

Browser tests use full Chromium in headless mode (`channel: "chromium"`).
Visual references must be reviewed with that renderer; the standalone headless
shell has different rendering and has crashed while recycling test contexts.

The real Sleep journal, Findings, Progress, neuron-model, ARSIS, cymatics, Learn and visual
browser configurations send their owned API process SIGTERM and wait up to
60 seconds. The backend fixture then removes its acquired bootstrap file and
temporary SQLite stores. Existing bootstrap paths are refused. SIGKILL and
power loss cannot run cleanup; logs and browser traces remain test evidence.

The microphone worklet discards the entire 50 ms envelope interval containing
a nonfinite sample. It clears both filters and the periodicity history and
reports zero RMS with `warming_up` and observational trust on the original
frame clock. Only fresh input can establish another lock. The recovery tests
run the shipped processor through the same audio host as the export checks
and validate the resulting messages with the browser parser.

The [native documentation contract](native-documentation.md) requires
JSDoc on newly added or materially changed exported TypeScript signatures while
keeping architecture and production-path examples in their canonical sources.

## Texts for a refused request

A page never shows the status of a refused request. `src/lib/failure-text.ts`
has the three functions that a new client or page uses: `statedReason` takes the
server's own sentence out of an answer, `refusalText` says what helps when there
is none, and `failureText` chooses between the message of an error and the
sentence of the page. An answer with a code or a list only is for the program,
so the page's sentence is shown.

## Closed-loop worklet telemetry

At startup and on output changes, measured latency requires a finite, positive
number accepted by the engine (at most 5000 ms) and an explicit true flag.
Rejected evidence replaces the previous profile with an unmeasured route.
If that also fails or the setter traps, the processor clears the shared
sequence or sends a null port snapshot, reports a safety fault and stops.

For each valid report the processor sends exactly 16 finite numbers in a MessagePort array or writes
16 Float64 values after the eight-byte shared header. The first Int32 is the
sequence number. Zero means no report and an odd value means a write is in
progress. The reader accepts a copy only between identical nonzero even reads,
retrying a changed sequence once. A shared session ignores port telemetry but
still receives fault and lifecycle events there.

| Slot | Meaning |
| --- | --- |
| 0 | Mode 0 SWS PLAS, 1 theta-gamma PAC, 2 RSA |
| 1 | Trust 0 admit, 1 hold, 2 off |
| 2 | Routing 0 inactive, 1 sub-cycle, 2 macro |
| 3 | Refusal 0 none, 1 A2DP, 2 latency limit, 3 insufficient tier, 4 unmeasured, 5 missing oscillator role, 6 sleep gate veto |
| 4–5 | Sensor and predicted ear phases in radians |
| 6–8 | Quality, nonnegative phase uncertainty in radians and order parameter R |
| 9–10 | Nonnegative total and actuation delays in milliseconds |
| 11–13 | Burst count, envelope gain and nonnegative rhythm frequency in Hz |
| 14–15 | Rendered frame and ingested packet counts |

For sensor input, the shared ring and MessagePort both pass the supplied rate
to the WASM projector. A missing, nonfinite or out-of-range rate (outside
1–4000 Hz) does not advance the ingested packet count. A rejected packet
does not replace the last accepted sample. The next valid packet can be
processed without resetting the worklet.

Quality, R and gain range from zero to one. Counts are nonnegative safe
integers. Unknown codes, fractional codes, malformed fields and torn reads
return `null`. No telemetry callback fires for an invalid sample. The UI
clears the previous reading on its next poll. A new valid report restores
the display without resetting the processor trust gate or overriding a fault.
Disposing the session stops polling and invalidates further reads.

## Loopback capture timing

From the block containing probe onset, the capture worklet expects the next
block to start at the previous start plus the previous block length. A size
change alone is valid. Missing or overlapping frames increase `frameGaps`
and invalidate the calibration. The reference and microphone alignment
checks still apply when this counter is zero.
