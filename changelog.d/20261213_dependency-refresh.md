<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Dependency and toolchain refresh
-->

# Changed (2026-12-13 — dependency and toolchain refresh)

- The app builds with Node.js 26.15.0 and pnpm 12.29.0, in CI and in the development container.
- jsdom 31.2.0, Geist 1.10.0 and the newest patch releases of the test and type packages are in the lock; the PostCSS and Browserslist overrides move to 8.5.35 and 4.29.6.
- The WebAssembly engine is rebuilt from the refreshed Rust lock of the backend.
- ESLint stays at 9, TypeScript at 6, Vite at 8.3.8 and Playwright at 1.65.2.
