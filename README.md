<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Web application README
-->

# Fluctara web app

<p align="center">
  <img src="docs/assets/fluctara_repo_header.png" width="1280" alt="Fluctara — Rust-first SCPN audio engine with biometric feedback: the closed loop from protocol to synthesis, listener, sensors, EVS and PID around the 16 SCPN layers">
</p>

[![CI](https://github.com/anulum/fluctara.com/actions/workflows/ci.yml/badge.svg)](https://github.com/anulum/fluctara.com/actions/workflows/ci.yml)
[![Coverage](https://codecov.io/gh/anulum/fluctara.com/branch/main/graph/badge.svg?precision=2)](https://codecov.io/gh/anulum/fluctara.com)
[![Version](https://img.shields.io/badge/version-0.5.3-blue)](https://github.com/anulum/fluctara.com/releases)
[![Docs](https://img.shields.io/badge/docs-guides-blue)][guides]
[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](https://www.gnu.org/licenses/agpl-3.0)
[![REUSE status](https://api.reuse.software/badge/github.com/anulum/fluctara.com)](https://api.reuse.software/info/github.com/anulum/fluctara.com)
[![OpenSSF Scorecard](https://api.securityscorecards.dev/projects/github.com/anulum/fluctara.com/badge)](https://scorecard.dev/viewer/?uri=github.com/anulum/fluctara.com)
[![OpenSSF Best Practices](https://www.bestpractices.dev/projects/17889/badge)](https://www.bestpractices.dev/projects/17889)
[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.24985464.svg)](https://doi.org/10.5281/zenodo.24985464)
[![Next.js 16](https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs)](https://nextjs.org/)
[![Node 26+](https://img.shields.io/badge/node-26%2B-green?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![GitHub Sponsors](https://img.shields.io/badge/GitHub%20Sponsors-anulum-ea4aaa?logo=githubsponsors&logoColor=white)](https://github.com/sponsors/anulum)
[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-anulum-ffdd00?logo=buymeacoffee&logoColor=black)](https://buymeacoffee.com/anulum)

[guides]: docs/workspaces.md

**The web application of Fluctara**: listening sessions, closed-loop biofeedback, device connections, a sound
Studio and account privacy, in English and Slovak. It is the front end of the
[Fluctara engine](https://github.com/anulum/fluctara), a Rust-first SCPN audio engine with biometric feedback and
Python orchestration, and it is served at **[app.fluctara.com](https://app.fluctara.com)**.

**[Open the app](https://app.fluctara.com)** · **[Website](https://fluctara.com)** ·
[Engine repository](https://github.com/anulum/fluctara) · [Engine manual](https://fluctara.com/manual/) ·
[System map](https://github.com/anulum/fluctara/blob/main/ECOSYSTEM.md) ·
[Workspace guide](docs/workspaces.md) · [Changelog](CHANGELOG.md) · [Security](SECURITY.md)

> **In production.** `app.fluctara.com` runs this repository's tagged releases, paired with the engine's
> release of the same version. Fluctara is research-grade software, not a medical device: no score or session
> in the app is evidence of a clinical effect, and no connected device is hardware-qualified yet.

## Contents

- [What you can do in the app](#what-you-can-do-in-the-app) · [Who it's for](#who-its-for) · [How it fits with the engine](#how-it-fits-with-the-engine)
- [Privacy, security and integrity](#privacy-security-and-integrity) · [Getting started](#getting-started) · [Verification](#verification) · [Deployment](#deployment)
- [Releases and versioning](#releases-and-versioning) · [Support, governance and contributing](#support-governance-and-contributing) · [License](#license) · [Citation](#citation) · [Disclaimer](#disclaimer)

## What you can do in the app

| Workspace | Route | What it does |
|-----------|-------|--------------|
| **Closed-loop sessions** | `/closedloop` | Server-adapted entrainment over `/ws/closedloop`, or a local WebAssembly `AudioWorklet` engine; every runtime module is checked against its SHA-256 before it runs |
| **Studio** | `/studio` | Six audio generators with the backend's own request constraints, saved revisions, carrier timelines, audio export, signal visuals and signal inspection |
| **Sleep and dream journal** | `/sleep` | With biometric consent you can save sleep stages, dreams and morning notes. You can manage clock settings and learning plans separately. |
| **ARSIS editorial listening** | `/arsis` | A declared goal and protocol catalogue, source-labelled suggestions, binaural and isochronic playback and separately submitted ratings |
| **Geometry lab** | `/ssgf` | Experimental compiled SSGF geometry with bounded runs; results stay simulation observables |
| **Single-neuron workspace** | `/neuron-model` | Synthetic single-neuron (LIF) simulation, frequency grids and fixed-input comparisons; no brain signal is measured |
| **Calibration passport** | `/calibration` | Headphone, hearing-threshold and optional tinnitus-match checks on the current output device, stored as revisions. [Open checks reset on consent withdrawal](docs/workspaces.md#calibration-passport) |
| **COSMOS chart readings** | `/cosmos` | Traditional readings of chart placements and aspects, labelled as cultural tradition and linked to evidence classes |
| **Devices** | `/devices` | The device catalogue with each connection path's status; supported sensors connect in Chromium browsers over Web Bluetooth, WebSerial or WebUSB |
| **Membership and billing** | `/membership` | Plans, grants and paid entitlements from one capability projection; plan changes, renewal and cancellation stay reachable |
| **Privacy and data** | `/privacy` | Consents, account-wide export and erasure, with the erasure receipt kept on screen after the session ends |

The [workspace guide](docs/workspaces.md) describes each workspace's lifecycle, limits and recovery, browser
sessions and local data, and how to qualify each one against a real backend.

## Who it's for

- **Listeners and research participants** who want structured audio sessions with honest labels about what is measured and what is not.
- **Researchers and clinicians in research settings** who run protocols, record self-reports and export their own data.
- **Product teams and partners** who want to see the engine working end to end in a real application before they integrate it.
- **Developers** who build on the engine's REST and WebSocket API and need a reference client that handles sessions, consent and failure honestly.

## How it fits with the engine

```mermaid
flowchart LR
    U((Listener)) --> B[Browser<br/>Next.js static export]
    B -->|REST · WebSocket| A[Engine API<br/>api.fluctara.com]
    A --> R[Rust engine<br/>SCPN · audio · EVS · closed loop]
    B --> W[WebAssembly and AudioWorklet<br/>local DSP]
    D[Sensors<br/>Web Bluetooth · WebSerial · WebUSB] --> B
```

The app is a static export served by Caddy. Everything that needs an account, a model or a stored record goes
through the engine's versioned API; real-time audio for local closed-loop sessions runs in the browser's audio
thread through WebAssembly modules built from the engine's Rust workspace, with their provenance pinned in
`config/wasm-provenance.json`. CI tests every change against a pinned engine revision.

## Privacy, security and integrity

- **Accounts and sessions.** Authentication uses cookies; session transitions are coordinated across tabs with Web Locks over HTTPS, and each finite API operation has a 15-second budget. Details: [workspace guide](docs/workspaces.md#browser-sessions-and-local-data).
- **Your data.** Consent, export and erasure live under Privacy & data and use the engine's rights endpoints; the engine's [privacy notice](https://github.com/anulum/fluctara/blob/main/PRIVACY.md) applies.
- **Not indexed, not for AI training.** The app is `noindex`. `public/robots.txt` lets every agent fetch it, so the directive is read, and refuses the whole app to named AI training crawlers and to the IETF `__usage_ai-training` preference.
- **Verified releases.** Each deploy checks the release byte for byte, verifies the live Content Security Policy and security headers against `config/web-baseline.json`, and restores the previous release when a check fails.
- **Module integrity.** WebAssembly and AudioWorklet modules are refused unless their bytes match the SHA-256 the build recorded.
- **Supply chain.** A CycloneDX runtime SBOM (`config/runtime-sbom.cdx.json`), a frozen pnpm lockfile, hash-locked Python tool locks, and `pnpm audit`, pip-audit and OSV-Scanner in CI. The [threat model](docs/THREAT_MODEL.md) and [SECURITY.md](SECURITY.md) cover the rest; report vulnerabilities to protoscience@anulum.li.

## Getting started

Requirements: Node 26 or newer and pnpm 12 (the version in `packageManager`).

```bash
git clone https://github.com/anulum/fluctara.com.git
cd fluctara.com
pnpm install --frozen-lockfile
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

Set `NEXT_PUBLIC_API_BASE` when targeting a non-local backend:

```bash
NEXT_PUBLIC_API_BASE=http://localhost:8000 pnpm dev
```

For a local engine, follow the [engine's quick start](https://github.com/anulum/fluctara#quick-start).

## Verification

```bash
pnpm lint
pnpm docs:check --base HEAD^
pnpm test
pnpm test:cov
pnpm build
```

`pnpm preflight` runs the CI gates locally; `config/ci-command-parity.json` keeps the two in step. The [development notes](docs/development.md) explain the coverage
suites and their floors, the native ambient fixtures, the robots policy test, the Chromium renderer used for
browser tests and the documentation contract. [Research software principles](docs/fair4rs.md) records how
the repository meets the FAIR principles and where it does not yet.

## Deployment

`pnpm serve:export` and the production Caddy site (`operations/caddy/fluctara.caddy`)
compress public static text responses when requested (Caddy offers zstd and gzip). Fonts and images retain their original
bytes; API and WebSocket responses remain outside this static compression policy.
Run `pnpm test:cov:static-export` to verify negotiated responses, cache headers,
clean routes and the CLI against the compiled export. `pnpm web:server:test` serves
the export and a real API with the production site file and the Caddy release of the
production host; `FLUCTARA_E2E_BACKEND_ROOT` names the backend checkout.

`pnpm build` uses the Webpack production bundler to keep the complete export
within the existing JavaScript and total-byte budgets, compacts whitespace in the audio worklets,
then finalises the service-worker manifest from the resulting bytes. Worklet
source files and their licence notices are retained; identifier mangling and
syntax optimisation are disabled. `pnpm web:gate:self-test` includes exact PCM
and message parity checks between original and packaged processors. The web
budget includes these worklets; packaging does not exclude them from the gate.

`app.fluctara.com` is a static export served by Caddy on the web server
(`/srv/fluctara-app/current`, a symlink to an immutable release in
`/srv/fluctara-app/releases/<UTC>`; each release carries its `DEPLOYED_SHA`).
**Always deploy with the script** — it builds with the production API base and refuses to ship a
build that is missing any route the backend links to from email (verify-email,
reset-password, account/email-change, unsubscribe, mail/preferences). It also checks
login, membership and session. It transfers an immutable release, checks it byte
for byte, checks those routes again before activation, activates it atomically, verifies the live
routes and that the live `/DEPLOYED_SHA` names the commit just released, and restores the previous
release if a check fails (`pnpm test:deploy-source` runs the whole flow against a disposable host). This is what prevents the frontend from drifting
behind the backend (which on 2026-06-29 broke real email verification):

```bash
TMPDIR="$release_scratch" FLUCTARA_RELEASE_SHA="$release_sha" \
  FLUCTARA_FRONTEND_HOST="$web_server" FLUCTARA_SSH_KEY="$web_server_key" ./deploy.sh
```

Set `web_server` to the SSH destination of the web server and `web_server_key` to
the private key file for it. Neither has a default, because this repository names
neither. The script stops before the build when one of them is missing.

**Host prerequisites.** The host needs `node` on root's `PATH`, because
`scripts/activate-static-release.sh` checks each release's HTML against its CSP
artefacts on the host before every cutover and rollback, and stops without it.
Production uses Ubuntu's `nodejs` package. The installed Caddy site must be the
reviewed `operations/caddy/fluctara.caddy`, which imports
`/srv/fluctara-app/.active-release.caddy`; every activation and rollback rewrites
that snippet. When the site file changes, install it **before** `./deploy.sh`:
take a dated backup, install the file, run `caddy validate --config /etc/caddy/Caddyfile`
and `systemctl reload caddy`. The script verifies the live security headers after
activation and restores the previous release when they differ from
`config/web-baseline.json`. On a host that has no snippet yet, the site cannot validate.
Run `./deploy.sh` once, which writes the snippet and restores the previous release
when the old site's headers fail, then install the site and deploy again.
`./deploy.sh` checks both prerequisites after the build and before it transfers anything.
It stops if the host has no `node`. It also stops if the host already has the snippet
but the installed site (`FLUCTARA_CADDY_SITE`, default
`/etc/caddy/sites/fluctara.caddy`) does not import it.

Use the full 40-character lowercase SHA of the exact frontend commit with a
green hosted CI run as `release_sha`. The script checks the clean `main` checkout
and release SHA before it builds or contacts the server. Verify CI separately.
Backend and frontend SHAs are separate release inputs. Set `release_scratch`
to an existing writable directory on the Linux release client's approved work
volume. The script resolves the path and refuses root-backed or nonpersistent
filesystems before it builds.

Overridable via env: `NEXT_PUBLIC_API_BASE`, `FLUCTARA_APP_URL`,
`FLUCTARA_FRONTEND_DIR`, `FLUCTARA_FRONTEND_RELEASE_ROOT`, `FLUCTARA_CADDY_SITE`.

After adding or renaming any page the backend emails link to, update
`REQUIRED_ROUTES` in `scripts/activate-static-release.sh` and redeploy.

The production build disables Webpack caching after repeated warmed builds failed while hashing cached contexts. `pnpm build:config:test` runs the installed production compiler twice against the real appearance entry and verifies complete options are preserved. This affects build caching; the existing static asset and browser performance limits still apply.

## Releases and versioning

- The version lives in `package.json`; every change is recorded in [CHANGELOG.md](CHANGELOG.md).
- Each release is an annotated tag with a [GitHub release](https://github.com/anulum/fluctara.com/releases), cut from a `main` commit with green CI, deployed with `./deploy.sh` and paired with the [engine release](https://github.com/anulum/fluctara/releases) of the same version.
- Only the deployed release receives security fixes; see [SECURITY.md](SECURITY.md).

## Support, governance and contributing

- **Help and questions:** [SUPPORT.md](SUPPORT.md).
- **Contributing:** [CONTRIBUTING.md](CONTRIBUTING.md); contributors are listed in [CONTRIBUTORS.md](CONTRIBUTORS.md).
- **Governance and maintainers:** [GOVERNANCE.md](GOVERNANCE.md) and [MAINTAINERS.md](MAINTAINERS.md).
- **Conduct:** [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
- **Architecture:** [ARCHITECTURE.md](ARCHITECTURE.md) and the [repository boundary decision](docs/adr/0001-repository-boundary.md).

## License

GNU Affero General Public License v3.0 ([AGPL-3.0-or-later](LICENSE)).

Commercial licensing available for proprietary use, OEM embedding, and closed-source derivatives.
Contact: protoscience@anulum.li | www.anulum.li

The PROTOSCIENCE and ANULUM marks in `docs/assets/brand/` are owner-supplied brand assets
(`LicenseRef-Owner-Supplied-Emblem`); the repository licence grants no trademark licence for them.

## Citation

See [CITATION.cff](CITATION.cff) for the machine-readable citation of this repository; the engine's
[citation](https://github.com/anulum/fluctara#citation) covers the engine.

Zenodo archives every release since 0.3.2. The DOI
[10.5281/zenodo.24985464](https://doi.org/10.5281/zenodo.24985464) always leads to the newest version. Its
page lists the DOI of each single version; cite that one to name exactly the code you used.

## Disclaimer

Fluctara is research software and an audio application. It is **not** FDA-cleared, CE-marked, or intended to
diagnose, treat, or prevent any medical condition. Scores and readings in the app are measurements or labelled
traditions, not evidence of an effect. Always consult qualified healthcare professionals for medical decisions.

---

<p align="center">
  <a href="https://www.anulum.li">
    <img src="docs/assets/protoscience_logo.png" height="44" alt="PROTOSCIENCE">
  </a>
  &nbsp;&nbsp;&nbsp;&nbsp;
  <a href="https://www.anulum.li">
    <img src="docs/assets/brand/anulum_aaa_transparent.png" height="70" alt="ANULUM">
  </a>
  &nbsp;&nbsp;&nbsp;&nbsp;
  <a href="https://www.anulum.li">
    <img src="docs/assets/fortis_studio_logo.jpg" height="70" alt="Fortis Studio">
  </a>
  <br>
  <em>Developed by <a href="https://www.anulum.li">ANULUM</a> / Fortis Studio under PROTOSCIENCE</em>
  <br>
  © 1996–2026 Miroslav Šotek. All rights reserved. |
  <a href="https://orcid.org/0009-0009-3560-0851">ORCID: 0009-0009-3560-0851</a>
</p>

## Text and data mining reservation

The rightsholder, Miroslav Šotek (ANULUM), expressly reserves the use of the
works in this repository for text and data mining, including the collection of
this content for, and its use in, training, fine-tuning or evaluating machine
learning and artificial intelligence models, in accordance with Article 4(3) of
Directive (EU) 2019/790 and the national provisions transposing it.

No permission for such use has been granted beyond what the licence in
`LICENSE` grants. This reservation does not change that licence: uses the
licence permits remain permitted on its terms, including its attribution and
share-alike conditions.

Reservation made on 2026-10-19. Requests for permission: contact the
rightsholder through the contact listed in this repository.
