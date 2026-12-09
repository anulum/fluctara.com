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

- Node.js 26 (the version CI uses) and pnpm 12.26.0 through Corepack (`corepack enable`); the `packageManager` field
  pins it.
- `pnpm install --frozen-lockfile`
- For the Python gates in preflight: Python 3.12 with `pip install --require-hashes -r requirements-ci-licence.txt`
  (REUSE) and `pip install --require-hashes -r requirements-ci-audit.txt` (the advisory auditor).
- `pnpm dev` starts the app; set `NEXT_PUBLIC_API_BASE` to reach a backend that is not on the same origin (see
  [README.md](README.md)).

## Before you open a pull request

`pnpm preflight` runs every CI gate a checkout can run: the dependency audits (pnpm and the Python tool lock),
ESLint and the calibration that proves ESLint and the type check refuse a known violation,
the licence-delivery guard, REUSE compliance, the workflow modularity, command parity and API consumption
checks, the runtime SBOM, the script calibrations, native documentation checks, every coverage suite with its floor,
the production build (which type-checks), the web baseline gate and the end-to-end suite. `pnpm ci:commands` proves
the list against the workflows; the browser suites that need the backend commit CI pins are recorded in
`config/ci-command-parity.json` with their reasons. During development the narrower commands are `pnpm lint`,
`pnpm test`, `pnpm test:cov` and `pnpm build`. `pre-commit install` enables the tracked hooks in
`.pre-commit-config.yaml` (gitleaks, typos, yamllint, pymarkdown and taplo, at the releases CI runs; taplo is the
binary on your PATH); an existing local hook keeps running beside them. It also installs the `commit-msg` hook, which
holds a new subject to Conventional Commits (`scripts/check-commit-subject.mjs`, the backend's rules).

## Quality contract

- Every changed line is covered by a test of real behaviour; scoped suites stay at 100 % and the main suite floors
  only ever rise. Nothing is skipped and no check is weakened to pass.
- TypeScript stays strict: no `@ts-ignore`, `@ts-expect-error` or `any` escapes.
- New files carry the SPDX header used throughout the repository.
- Commits follow Conventional Commits (`feat`, `fix`, `refactor`, `test`, `docs`, `bench`) and describe what changed
  and why; one coherent change per commit.
- User-visible behaviour changes are documented in the same change.

## Licensing

Fluctara is AGPL-3.0-or-later with a commercial licence available (protoscience@anulum.li). By contributing you agree
that your contribution is licensed under the same terms. See [GOVERNANCE.md](GOVERNANCE.md) for how changes are
reviewed and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) for conduct.
