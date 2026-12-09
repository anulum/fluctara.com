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

The native ambient fixtures (`tests/ambient/native-packets.json`, `native-stream.bin`) are
real packets the backend renders through `tests/ambient/build-fixtures.py`, and the vagal
golden samples (`src/lib/fixtures/vagal-rhythm-golden.json`) are the backend vagal renderer's
raw output from the same generator (`--vagal-golden`), as are the digests of each noise colour's
first quantum (`tests/ambient/noise-digests.json`, `--noise-digests`). Rendering is
deterministic, so `pnpm ambient:fixtures` renders them again with the backend checkout's
interpreter (`FLUCTARA_E2E_BACKEND_ROOT`, default `../FLUCTARA`; CI uses its pinned revision)
and fails on any byte difference; `--write` replaces them after a deliberate engine change.
`pnpm ambient:fixtures:test` proves the check.

`public/robots.txt` lets every agent fetch the app, so its noindex directives are
read, and refuses the whole app to the named AI training crawlers and to the IETF
`__usage_ai-training` preference. `pnpm robots:test` keeps that policy in CI.

Browser tests use full Chromium in headless mode (`channel: "chromium"`).
Visual references must be reviewed with that renderer; the standalone headless
shell has different rendering and has crashed while recycling test contexts.

The real Sleep journal, Findings, Progress, neuron-model, ARSIS, cymatics, Learn and visual
browser configurations send their owned API process SIGTERM and wait up to
15 seconds. The backend fixture then removes its acquired bootstrap file and
temporary SQLite stores. Existing bootstrap paths are refused. SIGKILL and
power loss cannot run cleanup; logs and browser traces remain test evidence.

The [native documentation contract](native-documentation.md) requires
JSDoc on newly added or materially changed exported TypeScript signatures while
keeping architecture and production-path examples in their canonical sources.
