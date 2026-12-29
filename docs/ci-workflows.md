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
| Security | `ci-security.yml` | `dependency-audit` | `pnpm audit` over every locked dependency, `pnpm audit:python` over the Python tool lock |
| Security | `ci-security.yml` | `osv-scan` | `pnpm osv-scan`: every lockfile and SBOM against the OSV database, with the dated exceptions of `osv-scanner.toml` |
| Security | `ci-security.yml` | `semgrep` | `pnpm semgrep-scan`: the public Semgrep rule packs over `src`, `scripts` and `benchmarks`; a finding outside `config/semgrep-reviewed.json` fails it |
| Security | `ci-security.yml` | `secret-scan` | `pnpm secret-scan`: gitleaks v8.30.1 (installed from a pinned revision) over the whole history with `.gitleaks.toml`; `pnpm secret-scan:control`: planted tokens inside and outside the test paths and a planted key under `src/` must fail it |
| Security | `ci-security.yml` | `codeql` | CodeQL over the scripts and sources, the Python tooling and the workflows; it runs while the repository is public |
| Security | `ci-security.yml` | `dependency-review` | dependency changes of a push or pull request against the advisory database; it runs while the repository is public |
| Security | `ci-security.yml` | `supply-chain` | OSV exception policy, Bandit on tracked Python tooling and the runtime SBOM comparison and negative controls |
| Documentation | `ci-documentation.yml` | `licence-and-metadata` | licence delivery, repository metadata, REUSE, screenshot exclusions and robots policy |
| Static analysis | `ci-static-analysis.yml` | `static-analysis` | lint and its calibration with the type check (a known violation of each must be refused), workflow modularity audit, command parity audit and API consumption snapshot, each with its calibration; ambient fixture and suite runner calibrations, live header verifier calibration |
| Documentation | `ci-documentation.yml` | `native-documentation` | changed-contract docs check, documentation ratchet and their self-tests |
| Unit quality | `ci-unit-quality.yml` | `unit-coverage` | fixture check and two parallel coverage jobs, each with the original suite thresholds |
| Unit quality | `ci-unit-quality.yml` | `development-container` | the shipped development container is built from its pinned images, installs the locked environment and passes the check that `CONTRIBUTING.md` names |
| Product validation | `ci-product-validation.yml` | `web-export` | compiler configuration, production build, web baseline and its negative control |
| Product validation | `ci-product-validation.yml` | `browser-regression` | cross-origin isolation in Chromium, Firefox and WebKit and Playwright regression with the existing fork and Dependabot fallback |
| Product validation | `ci-product-validation.yml` | `browser-native` | four parallel browser jobs on push and non-Dependabot same-repository pull requests |

## Parallel qualification

Run `pnpm test:cov` to exercise the full suite locally. CI sets `FLUCTARA_COVERAGE_SHARD`
on that command alone. The `main` runner owns the entire main suite and its coverage summary.
The `specialised` runner takes every other suite in package order. Both retain their own
diagnostics. Suites on the same runner stay sequential because some use fixed ports.
The two jobs have separate filesystems and backend processes. Coverage thresholds apply to
each suite as before. No percentage averaging or report merging is needed. After its
thresholds pass on a push, the `main` runner sends its line report to
[Codecov](https://codecov.io/gh/anulum/fluctara.com), which only displays it.
Codecov counts a line with an untaken branch as not covered, so the badge in the README shows a
lower figure than the line coverage of the run.

The build job archives the gated `out/` directory, including its hidden CSP manifest.
Browser runners download the artifact by ID, verify its SHA-256 before extraction and check
the manifest. Each has its own copy. The native matrix separates four workloads.

- `sessions` covers the model, geometry, cymatics, accounts and end-to-end chains, including
  the Python-only geometry and sleep cases.
- `signals` runs the visual and routing tests and the push-only cost measurements.
- `studio` exercises timeline editing, exports and experience bundles on a dedicated runner.
- `playback` runs the audio, learning and visual dose scenarios that rebuild the site.

A failing shard leaves its siblings running. The required `build` check still requires all
five categories to succeed. Run `pnpm suites:test` and `pnpm ci:modularity:test` after
changing the inventory, runner selection or artifact transfer.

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
- The checker indexes symbol references once per extraction. A TypeScript
  `typeof` query cannot send a request. Runtime aliases still count. A
  value passed to an unknown function still produces `ANY`, even when a
  different use of the same value has a known verb.
- Studio clients pass the complete route to the request helper. Project
  creation and updates use separate calls so that POST and PUT stay bound
  to their own paths. The protocol audio catalogue binds queued POST paths
  at declaration time. Session transition comparisons do not issue requests.
- The application test rejects an unreviewed `ANY` in the generated snapshot.
  Add the actual transport contract and its tests when introducing a helper.
  A concrete verb can still have more than one matching path because `{}`
  may span multiple segments. Compare the matched backend routes before
  considering retirement. The snapshot does not establish payload parity.

`pnpm api:consumption:test` builds small TypeScript projects that exercise each rule and
requires the exact operations, at 100 % line, branch and function coverage.

## Runtime SBOM

`config/runtime-sbom.cdx.json` is a CycloneDX 1.6 bill of materials of what the app ships: the
production dependencies of `package.json` and everything they pull in, as `pnpm-lock.yaml`
resolved them, with name, version, package URL, the lockfile's integrity hash and the dependency
graph. The application's package URL comes from its manifest name and version. It identifies
both the product in `metadata.component.purl` and the root of the dependency graph. Every graph
reference resolves to a package URL in the inventory. Packages reached only through optional
dependencies are scoped `optional`. Development dependencies are excluded. With no timestamp or
serial number, the same manifest and lockfile always produce the same bytes. `pnpm runtime-sbom` fails when
the committed file differs from the lockfile, and `pnpm runtime-sbom --write` regenerates it in
the same commit as the dependency change. A lockfile entry without an integrity hash, or with an
algorithm the generator does not know, fails the check. `pnpm runtime-sbom:test` pins these
rules at 100 % line, branch and function coverage. pnpm's own `pnpm sbom` is not used: each run
gets a new serial number and timestamp, and without `--lockfile-only` its components depend on
what the local store installed, so no drift check could compare its output.

## Command parity

`pnpm preflight` runs, in one local sequence, every CI gate a checkout can run, and
`pnpm ci:commands` proves it from the files against `config/ci-command-parity.json`. It fails
when:

- a preflight command runs in no CI step, or preflight joins its commands with anything but
  `&&`;
- a CI step runs a pnpm command that preflight neither runs nor reaches through a script it runs
  (`pnpm test:cov` runs `build:config:test`, for example), unless the inventory records it as
  setup or as CI-only with a reason;
- a package script runs neither in preflight nor in CI and is not recorded as manual with a
  reason;
- a named Playwright or Vitest configuration appears at the repository root or a suite
  under `config/test/` has no matching package script;
- an inventory entry is stale (a setup or CI-only command no step runs, a manual script that
  does not exist) or contradicts the files (a CI-only command preflight runs, a manual script CI
  or preflight runs);
- a workflow, job or step sets `continue-on-error`, overrides the shell (a step without one
  runs as `bash -e` and stops at the first failing command), masks a failure with `|| true`,
  `|| :` or `set +e`, or pipes a pnpm command (without `pipefail` only the last command of a
  pipe decides the status);
- a step invokes pnpm in a form the audit cannot read: only a line that starts with `pnpm`,
  optionally after `xvfb-run --auto-servernum`, counts.

Lines that do not invoke pnpm (package installation, virtual environments, native builds,
storage mounts) prepare the runner and are not compared. The CI-only commands are the
real-backend browser suites that run on push and non-Dependabot same-repository pull requests
against the backend commit CI pins and installs, the cost benchmarks that run on push, the fork
and Dependabot pull-request run of the browser suite without the backend replay runtime, and the
secret scan with its negative control, which need the gitleaks binary the job installs (hosted
secret scanning covers the repository only while it is public). The manual scripts are
the development servers, the live header check after a deployment, the suites that need a
sibling backend checkout and the on-demand benchmarks. The Python gates run through package
scripts too (`pnpm reuse:lint`, `pnpm audit:python`), so preflight needs those tools installed
(see `CONTRIBUTING.md`). `pnpm ci:commands:test` breaks each rule in a temporary copy and pins the
audit at 100 % line, branch and function coverage.

## Nightly browser smoke

`nightly-browsers.yml` builds the static export at 03:27 UTC daily or on manual
dispatch. It runs separately from pull requests and the required build gate.
Firefox and WebKit open the sign-in screen, switch to registration and back,
visit passkey recovery, select password reset and return to sign-in. The test
checks that the page uses HTTPS and a secure browser context. It submits no
forms and needs no backend or deployment key.

To reproduce the job from an installed checkout with OpenSSL available, run

```bash
pnpm build
pnpm exec playwright install --with-deps firefox webkit
pnpm test:e2e:nightly
```

Playwright starts the export server on `https://127.0.0.1:3102` with a fresh
self-signed certificate in memory. Only the nightly browser configuration
accepts this certificate. The default suite excludes `*.nightly.spec.ts`.
The existing three-engine isolation checks still run on pull requests.

## Weekly quality

`weekly-quality.yml` runs at 04:43 UTC on Wednesdays or on manual dispatch, apart from
pull requests and the required build gate. Its three jobs are independent:

- `mutation-ratchet` changes the safety, session and consent modules listed in
  `stryker.config.mjs` one operator at a time and reruns the tests beside them. The share
  of caught mutants may not fall below `config/mutation-baseline.json`. A silenced or
  unjudged mutant fails the run. After adding tests, raise the baseline with
  `pnpm mutation && node scripts/check-mutation.mjs --measure`.
- `dependency-review` keeps the knip report of unused files, exports and dependencies and
  of undeclared ones. A person reviews it. The job removes nothing and has no list of
  accepted findings.
- `dependency-canary` moves every dependency to the newest version within its declared
  major version in a disposable checkout. It then lints, runs the unit tests that start
  no backend and builds the export, which also checks types. New major versions are adopted by
  review.

## Supply-chain scorecard

`scorecard.yml` rates the default branch with [OpenSSF Scorecard](https://scorecard.dev) after
every push to `main`, at 05:53 UTC on Mondays, when a branch protection rule changes or on manual
dispatch. It is not part of the required build gate. The result is public at
<https://scorecard.dev/viewer/?uri=github.com/anulum/fluctara.com> and its findings appear under
code scanning. The service accepts a result only from a job that consists of approved actions,
so the job must not gain a shell step. A refused publication fails the run.

## Static release workflows

The three standalone release workflows have separate ownership from the five required
CI categories. `static-provenance.yml` delegates public version tags first to
`static-release.yml` and then to `static-signatures.yml`. The first of them also
supports manual rebuilds, which stop after the comparison. Two
`static-export` runners use independent checkouts and run the web gate.
`compare-static` compares the complete archives and returns a single artifact
ID. `attest-static` takes that artifact, checks its digests and attests the archive
and both manifests. It has no checkout and starts no tool that a build produced.
`sign-static` belongs to the separate signature workflow, takes the attested artifact,
checks the same digests and signs the same files with Sigstore. It cannot write
attestations. See the
[web runbook](operations/WEB_RESILIENCE_RUNBOOK.md) for offline comparison
and verification before deployment.

## Changing workflows

Each executable job in the five required categories has an ordered list in
`config/ci-workflow-inventory.json` under `step_owners`, keyed by category number and job.
Review the owning category when adding, removing or moving a step. The audit compares
action families independently of version pins, records package commands in execution
order and identifies other steps by their command or multiline shell step name. Keep
multiline shell names descriptive and review their bodies with the workflow diff.
For example, swapping a licence check and a lint command fails even though both commands
still run in CI. Run `pnpm ci:modularity:test` and `pnpm ci:commands:test` after edits.

`config/ci-workflow-inventory.json` is the versioned record of this ownership. Any change to
a workflow file, job name, category, dependency or limit must update the inventory in the
same commit. `pnpm ci:modularity` checks the workflows against it and fails when:

- a workflow file exists that the inventory does not name, or a named file is missing;
- the coordinator gains steps, write permission, other triggers or policy beyond its surface;
- a job is owned twice, depends on a job in another category, or appears in a different order;
- a reusable CI category exposes another trigger or gains write permission,
- the static release jobs change ownership, bypass comparison or widen signing permissions,
- an action is not pinned to a full commit SHA;
- the required gate stops aggregating every category, loses `if: always()`, changes its
  check name, or no longer fails on any non-success result;
- a file exceeds the recorded line or byte limits;
- the three backend qualification checkouts diverge or stop pinning a full commit SHA, a
  real-backend browser step in `ci-product-validation.yml` stops running on non-Dependabot
  same-repository pull requests, or the synthetic browser fallback runs outside fork and
  Dependabot pull requests.

`pnpm ci:modularity:test` breaks each of these rules in a temporary copy and requires the audit
to report it, including the former single-job workflow. A change to a step's commands must
also keep `pnpm ci:commands` passing (see Command parity above).
