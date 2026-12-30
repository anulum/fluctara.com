<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Contributing to the frontend
-->

# Contributing

## Set up

Open the repository with **Dev Containers: Reopen in Container** in VS Code,
or run `devcontainer up --workspace-folder .` with Docker Engine and the
[Development Containers CLI](https://github.com/devcontainers/cli). It
installs the locked app dependencies with Node.js 26.15.1 and pnpm 12.31.0,
and sets up Python 3.14.11 for the repository checks.

To check the environment, run `bash .devcontainer/check-environment.sh` in a container terminal:
it prints the Node.js, pnpm and Python versions, checks the changelog preview and type-checks
the app. CI builds this container on every push, runs its post-create command as the
development user and then runs the same check (job `development-container`).

Run `pnpm dev` from the container terminal. VS Code forwards port 3000.
Use `NEXT_PUBLIC_API_BASE` when the frontend needs a backend on a separate
origin. For a local setup outside the container, follow these steps.

- Node.js 26 (the version CI uses) and pnpm 12.31.0 through Corepack (`corepack enable`); the `packageManager` field
  pins it.
- `pnpm install --frozen-lockfile`
- For preflight, put uv on `PATH` (CI uses 0.14.0) and use Python 3.14 with
  `pip install --require-hashes -r requirements-ci-licence.txt`
  (REUSE), `pip install --require-hashes -r requirements-ci-audit.txt` (the advisory auditor) and
  `pip install --require-hashes -r requirements-ci-bandit.txt` (Bandit).
- `pnpm dev` starts the app; set `NEXT_PUBLIC_API_BASE` to reach a backend that is not on the same origin (see
  [README.md](README.md)).

## Python tooling and backend contracts

Run `pnpm test:python-types` from the app checkout to check every Git-tracked
`.py` file with `mypy --strict`. This includes the changelog renderer and the
ambient fixture generator. The latter imports the backend's audio contracts,
so use the same backend as `pnpm ambient:fixtures`. The default is `../FLUCTARA`.
Set `FLUCTARA_E2E_BACKEND_ROOT` to select another checkout.

To reproduce CI, use the backend revision pinned in `ci-unit-quality.yml`.
In that checkout, create `.venv` with Python 3.14.11, install
`requirements/ci/requirements-ci-py3.14.txt` with `--require-hashes` (includes mypy 2.5.0)
and install the backend with `.venv/bin/python -m pip install -e . --no-deps`.
The checker reads the backend's `pyproject.toml` and source tree directly.
The native extension is needed for audio rendering only.

Preflight and the specialised unit shard also run `pnpm test:python-types:control`.
It adds a new Python file to a temporary Git index and requires both a type
mismatch and a missing function annotation to be reported.

## Refresh the Python requirements

After editing a `requirements-ci-*.in` file, use Python 3.14 and uv from the
repository root. The first command keeps compatible pins. Add `--upgrade`
to reconsider transitive dependencies too.

```sh
python scripts/refresh_python_locks.py
git diff -- 'requirements-ci-*.txt'
```

The script generates hashes for all five locks. It resolves audit, licence
and lint first so Bandit and Scriv read the new constraints. A failed
compile leaves the previous set in place. Running `uv pip compile` directly
on a lock would discard the licence above its generated command. The
changelog lock carries its licence in `REUSE.toml`.

Run `pnpm test:python-locks` to check the refresh with local wheels and uv
offline. Preflight and the specialised unit shard run the same command.
The test writes only to a temporary directory and leaves the five locks
in the checkout untouched.

## Dockerfile checks

With Hadolint 2.19.0 on `PATH`, run `pnpm lint:dockerfiles` from the repository root.
CI verifies the Linux x86-64 release checksum before running the same check.
Preflight and CI require `.devcontainer/Dockerfile` in Git and lint
tracked `Dockerfile`, `Dockerfile.*` and `*.dockerfile` names at any depth, ignoring case.
Even informational findings fail the check. Run `pnpm test:dockerfiles` to verify discovery
and the failure threshold in a temporary Git repository.

## Changelog fragments

Add one `changelog.d/YYYYMMDD_short-slug.md` file for each notable change.
Use the usual file licence header, a level-one heading such as
`# Fixed (2026-12-10 — a concise summary)`, and a Markdown list for the
details. Use the same date in the filename and heading. Scriv renders
it as a level-three Keep a Changelog heading under `[Unreleased]`.

The development container includes Scriv. For local setup and a preview,
run these commands from the repository root.

```bash
python -m pip install --require-hashes -r requirements-ci-changelog.txt
pnpm changelog:check
mkdir -p build
python scripts/render_changelog.py > build/CHANGELOG.preview.md
```

The preview lists fragments newest first, in filename order for the same
date. For a release, review the preview, apply the selected entries to
`CHANGELOG.md`, and remove the corresponding fragments in the release commit.

## Before you open a pull request

`pnpm preflight` runs every CI gate a checkout can run: the dependency audits (pnpm and the Python tool lock),
ESLint and the calibration that proves ESLint and the type check refuse a known violation,
the licence-delivery guard, REUSE compliance, the workflow modularity, command parity and API consumption
checks, the runtime SBOM, the script calibrations, documentation and changelog checks, every coverage suite with its floor,
the production build (which type-checks), the web baseline gate and the end-to-end suite. `pnpm ci:commands` proves
the list against the workflows; the browser suites that need the backend commit CI pins are recorded in
`config/ci-command-parity.json` with their reasons. During development the narrower commands are `pnpm lint`,
`pnpm test`, `pnpm test:cov` and `pnpm build`. `pre-commit install` enables the tracked hooks in
`.pre-commit-config.yaml` (gitleaks, typos, yamllint, pymarkdown and taplo, at the releases CI runs; taplo is the
binary on your PATH); an existing local hook keeps running beside them. It also installs the `commit-msg` hook, which
holds a new subject to Conventional Commits (`scripts/check-commit-subject.mjs`, the backend's rules).

## Frontend guide site

Use the selected guides in `typedoc.site.json` for the rendered documentation.
The native JSDoc gate continues to check the exported contracts. To build and
verify the guide site locally, install Chromium if needed and run the same
checks as CI.

```sh
pnpm exec playwright install chromium
pnpm docs:tools
pnpm docs:build
pnpm docs:prose
pnpm docs:links
pnpm docs:a11y
pnpm docs:archive:test
```

Build a version archive from the release's checked-out guide sources.
Use a new output directory and pass the previous archive to retain older
versions. The result has links to each version and a copy of the latest guide.

```sh
pnpm docs:archive --version 0.5.1 --output build/docs-release-0.5.1
pnpm docs:archive --version 0.5.2 --output build/docs-release-0.5.2 --previous build/docs-release-0.5.1
```

`pnpm docs:links:external` audits HTTP links using a one-day cache and writes
`build/docs-external-links.json`. Private GitHub links require public visibility
for that audit. The browser report is written to `build/docs-accessibility.json`.

## Quality contract

- Every changed line is covered by a test of real behaviour; scoped suites stay at 100 % and the main suite floors
  only ever rise. Nothing is skipped and no check is weakened to pass.
- A time limit of a test only stops one that hangs. Take it from `config/test/limits.ts`, in minutes,
  never from the time that the test usually needs. Budgets that measure the application keep their values.
- TypeScript stays strict: no `@ts-ignore`, `@ts-expect-error` or `any` escapes.
- New files carry the SPDX header used throughout the repository.
- Commits follow Conventional Commits (`feat`, `fix`, `refactor`, `test`, `docs`, `bench`) and describe what changed
  and why; one coherent change per commit.
- User-visible behaviour changes are documented in the same change.

## Licensing

Fluctara is AGPL-3.0-or-later with a commercial licence available (protoscience@anulum.li). By contributing you agree
that your contribution is licensed under the same terms. See [GOVERNANCE.md](GOVERNANCE.md) for how changes are
reviewed and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) for conduct.
