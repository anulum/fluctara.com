<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Import layers
-->

# Changed (2026-12-21 — Import layers)

- ESLint now enforces the import layers: route modules may use components
  and the library, components may use the library, and the library uses
  neither at run time. The room sharing scopes moved into the library, which
  had imported them from a component.
