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

- Node.js 24 (the version CI uses) and pnpm 12.4.2 through Corepack (`corepack enable`); the `packageManager` field
  pins it.
- `pnpm install --frozen-lockfile`
- `pnpm dev` starts the app; set `NEXT_PUBLIC_API_BASE` to reach a backend that is not on the same origin (see
  [README.md](README.md)).

## Before you open a pull request

`pnpm preflight` runs the same gates as CI: dependency audit, ESLint, the licence-delivery guard, modularity and API
consumption checks, native documentation checks, every coverage suite with its floor, the production build (which
type-checks), the web baseline gate and the end-to-end suite. During development the narrower commands are
`pnpm lint`, `pnpm test`, `pnpm test:cov` and `pnpm build`.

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
