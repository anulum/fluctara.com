<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — CI workflow ownership
-->

# CI workflow ownership

Continuous integration is split by responsibility. `.github/workflows/ci.yml` is only a
coordinator: it declares the triggers, calls one reusable workflow per category and holds
the required gate. The gate keeps the check name `build`, runs even when a category fails,
and succeeds only when all five categories report success.

| Category | Workflow | Job | Runs |
|---|---|---|---|
| Security | `ci-security.yml` | `dependency-audit` | `pnpm audit --prod --audit-level moderate` |
| Static analysis | `ci-static-analysis.yml` | `static-analysis` | lint, workflow modularity audit and its calibration, API consumption snapshot and its calibration, runtime SBOM and its calibration |
| Documentation | `ci-documentation.yml` | `native-documentation` | changed-contract docs check, documentation ratchet and their self-tests |
| Unit quality | `ci-unit-quality.yml` | `unit-coverage` | Vitest with coverage thresholds |
| Product validation | `ci-product-validation.yml` | `build-and-browser` | static build, web baseline gate and its self-test, Playwright suite |

The web baseline gate and the browser suite read the static export that the build step
writes, so they share one job with it instead of passing an artefact between categories.

## API consumption snapshot

`config/api-consumption.json` lists every server operation the app sends: method, path and the
source files that send it. The backend compares its routes with a copy of this file to decide
which of them the app uses, so the file may over-state use but must never under-state it.
`pnpm api:consumption` rebuilds the list with the TypeScript checker and fails when the
committed file differs; `pnpm api:consumption --write` regenerates it, and the diff belongs in
the same commit as the client change.

- Paths are resolved through template literals, concatenation, string-literal unions,
  constants (also imported ones) and function returns. A part the checker cannot resolve is
  written `{}`: characters not known statically, possibly none, one segment or several.
- Methods come from the transport rules in `scripts/api-consumption.mjs` (`TRANSPORTS`): the
  `method` of a RequestInit, a POST-when-body helper, or a fixed method. A rule that matches no
  call fails the check, so a renamed helper cannot silently drop its operations.
- A path handed to code the extraction cannot follow (an unknown function, an object property,
  an array) is recorded with the method `ANY` and a trailing `{}`. Literals that are only
  compared, such as the session-changing paths, are not sends.
- WebSocket upgrades are recorded with the method `WS`.

`pnpm api:consumption:test` builds small TypeScript projects that exercise each rule and
requires the exact operations, at 100 % line, branch and function coverage.

## Runtime SBOM

`config/runtime-sbom.cdx.json` is a CycloneDX 1.6 bill of materials of what the app ships: the
production dependencies of `package.json` and everything they pull in, as `pnpm-lock.yaml`
resolved them, with name, version, package URL, the lockfile's integrity hash and the dependency
graph. A package reached only through optional dependencies (platform binaries, optional peers)
is scoped `optional`; development dependencies are not listed. The document has no timestamp or
serial number, so the same lockfile always gives the same bytes. `pnpm runtime-sbom` fails when
the committed file differs from the lockfile, and `pnpm runtime-sbom --write` regenerates it in
the same commit as the dependency change. A lockfile entry without an integrity hash, or with an
algorithm the generator does not know, fails the check. `pnpm runtime-sbom:test` pins these
rules at 100 % line, branch and function coverage. pnpm's own `pnpm sbom` is not used: each run
gets a new serial number and timestamp, and without `--lockfile-only` its components depend on
what the local store installed, so no drift check could compare its output.

## Changing workflows

`config/ci-workflow-inventory.json` is the versioned record of this ownership. Any change to
a workflow file, job name, category, dependency or limit must update the inventory in the
same commit. `pnpm ci:modularity` checks the workflows against it and fails when:

- a workflow file exists that the inventory does not name, or a named file is missing;
- the coordinator gains steps, write permission, other triggers or policy beyond its surface;
- a job is owned twice, depends on a job in another category, or appears in a different order;
- a reusable workflow exposes anything other than `workflow_call` or write permission;
- an action is not pinned to a full commit SHA;
- the required gate stops aggregating every category, loses `if: always()`, changes its
  check name, or no longer fails on any non-success result;
- a file exceeds the recorded line or byte limits.

`pnpm ci:modularity:test` breaks each of these rules in a temporary copy and requires the audit
to report it, including the former single-job workflow. `pnpm preflight` runs the same commands
as CI in one local sequence. `pnpm test:e2e:audio-real` needs the sibling backend checkout and is
not part of CI.
