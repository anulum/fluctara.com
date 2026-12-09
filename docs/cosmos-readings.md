<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- Commercial license available -->
<!-- © Concepts 1996–2026 Miroslav Šotek. All rights reserved. -->
<!-- © Code 2020–2026 Miroslav Šotek. All rights reserved. -->
<!-- ORCID: 0009-0009-3560-0851 -->
<!-- Contact: www.anulum.li | protoscience@anulum.li -->
<!-- Fluctara — Reading chart placements and aspects. -->

# COSMOS chart readings

In **Sky** or **Natal chart**, select a body on the wheel or in the positions
table, then choose **Read … placement**. With a known observer place, the
reading includes the house computed by that chart. Without a place it describes
only the planet and its sign. **Read tradition** beside a supported aspect
opens a reading of that pair. Nothing is requested until you choose a reading.

The panel labels every reading **Cultural tradition** and includes the library
notice. These texts report astrological tradition; they are not astronomical
findings, measured effects, medical advice or descriptions of a person.
**Learn: …** opens the entries used to compose the reading, where their evidence
classes, bibliographic sources and controlled-test discussion are available.

The library currently covers ten planets, twelve signs, twelve houses and six
aspect kinds: conjunction, opposition, trine, square, sextile and quincunx.
North Node, Chiron and other aspect kinds have no authored reading. The chart
keeps their computed positions and contacts visible while stating the gap.

A changed chart moment, body selection, placement or aspect set clears the
previous reading and cancels its request. Readings are unavailable while a
replacement chart is pending or failed. A failed reading has a retry control
and displays a fixed message. The reading requests carry only planet/sign/house
or the aspect pair and kind; they do not include birth time or birthplace.
This workflow adds no storage of birth data or readings and no public sharing.

## API and browser verification

`src/lib/learn-reading-api.ts` calls the existing authenticated
`/api/v1/learn/readings/placement` and `/api/v1/learn/readings/aspect` routes.
Unsupported inputs are refused before a request. Responses must carry the
`cultural_tradition` evidence label. `ChartReadings` is shared by both current
chart views; the older predecessor application is not a second implementation.
The Python/Rust chart calculations and interpretation library are unchanged.

From this app checkout, with the sibling backend environment installed:

```sh
pnpm test:e2e:learn-real
pnpm build
pnpm web:gate
```

The suite builds its own export against the disposable API (`NEXT_PUBLIC_API_BASE=http://127.0.0.1:8767`),
so the second build restores the production export before the web gate. CI runs it on push against the
backend commit it pins (`FLUCTARA_E2E_BACKEND_ROOT`).

The dedicated browser configuration uses disposable loopback servers, real
FastAPI authentication and SQLite accounts, and actual chart/reading responses.
It verifies desktop and mobile placement/aspect/source navigation, house
binding, context replacement and the unsupported-vocabulary boundary. Its CSP
bypass permits the disposable loopback API only inside that browser run; the
shipped CSP is unchanged. Session bootstrap files live in ignored `output/playwright/` and
must not be published. The final build restores the normal same-origin API.
This local verification does not establish hosted CI or production deployment.
