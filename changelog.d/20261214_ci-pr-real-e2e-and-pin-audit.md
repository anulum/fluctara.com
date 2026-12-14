<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Pull-request real browser suites and backend-pin modularity audit
-->

# Changed (2026-12-14 — Pull-request real browser suites and backend-pin modularity audit)

- `.github/workflows/ci-product-validation.yml` now runs the real-backend Playwright suites on non-Dependabot same-repository pull requests as well as pushes against the pinned backend checkout, routing fork and Dependabot pull requests (which do not receive Actions secrets) to the synthetic `--grep-invert` fallback while keeping cost benchmarks push-only.
- `scripts/audit-ci-workflow-modularity.mjs` now requires all three backend qualification checkouts across `ci-unit-quality.yml` and `ci-product-validation.yml` to share one full 40-character commit SHA, requires non-Dependabot same-repository pull-request execution for the real-backend browser steps, and restricts the synthetic fallback to fork and Dependabot pull requests.
