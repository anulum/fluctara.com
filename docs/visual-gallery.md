<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Visual gallery contract
-->

# Visual gallery

The authenticated `/visuals` route discovers server-owned figures, colour schemes and modulation definitions from `/api/v1/visual/catalogue`. The page displays motionless SVG samples for verified figure IDs, filters them by category or search, and shows requested-but-unavailable views without fake previews. The versioned parser refuses unsupported schemas and any sale-state/export mismatch.

No gallery control starts a renderer, enters checkout, or exports a file. Consent-gated and contract-conflict figures remain explicitly non-exportable; qualified emitted-light output is unavailable without separate device-specific evidence. Visuals are not medical guidance or measured observations. POLAR is the default live payment environment; STRIPE is secondary. The gallery itself is independent of either payment provider.

For rollback, remove the `/visuals` discovery entry and route while retaining the backend visual vocabulary and its sale gates. The API can continue serving read-only discovery without granting new authority.
