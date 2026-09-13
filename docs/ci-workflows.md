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
| Static analysis | `ci-static-analysis.yml` | `static-analysis` | lint, workflow modularity audit and its calibration |
| Documentation | `ci-documentation.yml` | `native-documentation` | changed-contract docs check, documentation ratchet and their self-tests |
| Unit quality | `ci-unit-quality.yml` | `unit-coverage` | Vitest with coverage thresholds |
| Product validation | `ci-product-validation.yml` | `build-and-browser` | static build, web baseline gate and its self-test, Playwright suite |

The web baseline gate and the browser suite read the static export that the build step
writes, so they share one job with it instead of passing an artefact between categories.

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
