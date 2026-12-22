<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Changelog fragment
-->

# Security (2026-12-22 — Semgrep scan of the sources)

- CI scans the TypeScript, JavaScript and Python sources with the public Semgrep rule packs.
  A finding fails the run unless `config/semgrep-reviewed.json` lists it with the reason why
  it is safe.
