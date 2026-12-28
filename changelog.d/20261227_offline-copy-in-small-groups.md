<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — The offline copy waits for the page
-->

# Changed (2026-12-27 — the offline copy waits for the page)

- The first visit loads the page before the copy for use without a connection.
  The browser used to ask for all files of the copy while the page was still
  loading. It now stores them in small groups once the page has loaded.
- A visit that ends early keeps what has arrived, and the next one goes on from
  there. Until the copy is whole, some pages do not open without a connection.
- After an update the former copy answers without a connection until the new one
  is whole, so one page never mixes two versions.
- The browser stores only the offline page when it saves data.
