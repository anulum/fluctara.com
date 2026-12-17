<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara Frontend — Review of the two accepted minimatch advisories
-->

# Security (2026-12-17 — the accepted minimatch advisories reviewed again)

- GHSA-g3hv-75wg-m249 and GHSA-c859-jr93-m5j4 were reviewed again on their due date. typedoc
  0.28.20 is still the latest release and still requires `minimatch ^10.2.5`; its 1.0.0 dev
  builds are older and require `^3.0.0`. Both advisories are still active and fixed only in
  minimatch 11. The path stays documentation tooling, absent from the production dependency
  tree. The next review is due 2026-12-31 in `osv-scanner.toml` and `pnpm-workspace.yaml`.
