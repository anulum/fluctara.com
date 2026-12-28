<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Frontend threat model
-->

# Threat model

## Assets

Account sessions (cookies, CSRF state), locally stored personal notes and preferences, purchased programme files kept
in the Library, and the integrity of the audio the application renders.

## Threats and controls

| Threat | Control |
|---|---|
| Script injection or framing | Strict Content-Security-Policy from Caddy (`default-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `form-action 'self'`, `script-src 'self' 'wasm-unsafe-eval'` with per-route build-time SHA-256 inline-script hashes and no `'unsafe-inline'`, plus `trusted-types default nextjs#bundler; require-trusted-types-for 'script'` enforced by the default policy that `public/ui-init.js`, the parser-blocking script at the top of each page's body, registers before hydration; Next.js chunks load through `nextjs#bundler`); React escaping; no `dangerouslySetInnerHTML` on user data |
| Cross-origin reads through shared memory or embedding (Spectre-class side channels) | every page is cross-origin isolated: `Cross-Origin-Opener-Policy: same-origin` with `Cross-Origin-Embedder-Policy: require-corp`; the app's resources send `Cross-Origin-Resource-Policy: same-origin` and the API host `same-site`. The web baseline gate refuses a weaker COOP, COEP or API policy, and `pnpm test:e2e:isolation` loads every exported page in Chromium, Firefox and WebKit and fails when a page is not isolated or COEP refused anything it loads |
| Session theft or confusion across tabs | HTTP-only session cookies set by the backend; CSRF tokens on state-changing calls; one origin-wide Web Lock serialises cookie transitions; a delayed 401 cannot retry under a different account |
| Stale or poisoned offline shell | the service-worker manifest is generated from the built bytes and versioned per build; the worker compares each file with its digest from the build before it stores it; privacy controls delete the offline cache |
| Data left in a shared browser | account-keyed stores; **Sign out & clear** and account deletion clear every store separately and name any store the browser refused |
| Tampered or partial release | releases are built from a green commit, transferred as an immutable directory, checked byte for byte and switched atomically with automatic rollback |
| Dependency compromise | frozen `pnpm-lock.yaml` installs, `pnpm audit` in CI and preflight, pinned package manager |
| Unsafe audio output | worklet amplitude and intensity parameters are clamped to [0, 1]; the packaged worklets are checked for exact PCM parity with their sources |

## Out of scope

Server-side authorisation, data storage and payment handling belong to the backend and its own threat model.
