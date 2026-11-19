<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Frontend changelog
-->
# Changelog

This changelog starts on 2026-11-18; earlier changes are recorded in the Git history.

## [Unreleased]

### Added

- Data-compiled conduction-delayed Kuramoto-Sakaguchi-PRC mode on `/scpn` (`POST /api/v1/scpn/compile` and
  `GET /api/v1/scpn/layers/frequency-band?mode=compiled`), exposing `phase_synchronisation` and
  `cluster_desynchronisation` objectives, optional personal calibration anchors, SHA-256 program provenance,
  calibration and illustrative-prior disclosures, and subnetwork order/metastability readouts alongside the
  classic 16-layer UPDE solver.
- A drift check for the native ambient fixtures: `pnpm ambient:fixtures` renders them again with the pinned backend and
  fails on any byte difference (in CI after the backend is built); `pnpm ambient:fixtures:test` proves it.
- Weekly dependency updates for npm packages and pinned GitHub Actions, and a funding file with the same sponsorship
  destinations as the backend repository.
- Security policy, contribution guide, code of conduct, support and governance statements, code owners, issue forms
  and a pull-request template; editor and line-ending defaults; architecture notes, a threat model and the first
  architecture decision record.
