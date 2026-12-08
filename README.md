<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Product frontend guide
-->

# Fluctara Product Frontend

This Next.js app is the current Fluctara product frontend source of truth.

- Build new product UI work here.
- The archived Svelte frontend is retired; do not use, develop or port it into this app.
- The canonical upstream is `github.com/anulum/fluctara.com`; publication and deployment remain separately authorised release actions.
- Production is `https://app.fluctara.com`; no separate preview host is configured.
- The whole system, backend and native engine included, is mapped in the backend repository's
  [ECOSYSTEM.md](https://github.com/anulum/fluctara/blob/main/ECOSYSTEM.md).

## Getting Started

Run the development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

Set `NEXT_PUBLIC_API_BASE` when targeting a non-local backend:

```bash
NEXT_PUBLIC_API_BASE=http://localhost:8000 npm run dev
```

## Verification

```bash
npm run lint
npm run docs:check -- --base HEAD^
npm run test
npm run test:cov
npm run build
```

`test:cov` runs every coverage suite in order through `scripts/run-suites.mjs`. A
failing suite does not stop the later ones; the run fails at the end and names
every failed suite, so one red suite cannot hide another. Each suite keeps its own
thresholds. `pnpm suites:test` proves the runner. A suite below 100 % holds the
total its last green CI run measured; that floor only ever rises, toward 100 %.
Node's test runner reads a coverage threshold as a whole percentage (it accepts
84.88 % against `--test-coverage-branches=84.9`), so a `node --test` suite below
100 % holds its measured total rounded down to a whole percent.

The native ambient fixtures (`tests/ambient/native-packets.json`, `native-stream.bin`) are
real packets the backend renders through `tests/ambient/build-fixtures.py`, and the vagal
golden samples (`src/lib/fixtures/vagal-rhythm-golden.json`) are the backend vagal renderer's
raw output from the same generator (`--vagal-golden`), as are the digests of each noise colour's
first quantum (`tests/ambient/noise-digests.json`, `--noise-digests`). Rendering is
deterministic, so `pnpm ambient:fixtures` renders them again with the backend checkout's
interpreter (`FLUCTARA_E2E_BACKEND_ROOT`, default `../FLUCTARA`; CI uses its pinned revision)
and fails on any byte difference; `--write` replaces them after a deliberate engine change.
`pnpm ambient:fixtures:test` proves the check.

`public/robots.txt` lets every agent fetch the app, so its noindex directives are
read, and refuses the whole app to the named AI training crawlers and to the IETF
`__usage_ai-training` preference. `pnpm robots:test` keeps that policy in CI.

Browser tests use full Chromium in headless mode (`channel: "chromium"`).
Visual references must be reviewed with that renderer; the standalone headless
shell has different rendering and has crashed while recycling test contexts.

The real Sleep journal, Findings, Progress, neuron-model, ARSIS, cymatics, Learn and visual
browser configurations send their owned API process SIGTERM and wait up to
15 seconds. The backend fixture then removes its acquired bootstrap file and
temporary SQLite stores. Existing bootstrap paths are refused. SIGKILL and
power loss cannot run cleanup; logs and browser traces remain test evidence.

The [native documentation contract](docs/native-documentation.md) requires
JSDoc on newly added or materially changed exported TypeScript signatures while
keeping architecture and production-path examples in their canonical sources.

## Usage

### Sleep and dream journal

/sleep, under Practice and Discover, brings together all thirteen native
reported sleep/dream/civil-clock recording operations in English and Slovak.
Reported stage minutes, private narratives and preferred HH:MM times retain
their sources and recording timestamps. Unavailable physiology stays unknown;
the editorial catalogue and cue-intent receipt emit no audio or haptic output.

After an unconfirmed append, read the actual saved records and explicitly
acknowledge the uncertain outcome before another write. Cancelling a refresh
after a confirmed write preserves that confirmation and marks the lists stale.
Private JSON download contains only the admitted newest100 loaded lists;
account-wide export and erasure remain under Privacy & data. Account changes
discard the mounted page's private drafts.

The [complete journal guide](../FLUCTARA/docs/manual/userguide/sleep-journal.md)
describes lifecycle, limits and recovery. The separate advanced-sleep audio
and questionnaire family is independent of this page.

Run the focused actual-cookie API/SQL/Chromium qualification locally:

```sh
npm run test:cov:sleep
npm run ui:init:test
npm run build
npm run web:gate
npm run test:e2e:sleep-real
FLUCTARA_TEST_RUNTIME_PYTHON=.venv-ci-py3.11/bin/python npm run test:e2e:sleep-real
```

The distinct Python-only installation exercises the same complete recording
workflow without the optional compiled geometry extension. The small shared
/ui-init.js applies stored appearance synchronously before paint; every
static route retains its original fonts. Build and browser budgets are fixed.

### Geometry lab

`/ssgf`, under Practice and Discover, exposes experimental compiled SSGF
geometry with complete English/Slovak controls. Account REST and connection
WebSocket engines have independent transient lifetimes. All twelve native
log fields, seventeen audio intent fields and five observed metric histories
remain simulation results; the lab emits no audio or physiological claim.

Explicit save/reload/remove persists only the complete private controls.
Decimal-text seeds preserve all unsigned64 digits. Each advancement permits
1–100 outer cycles, with 200 per geometry lifetime. Interrupted REST work
requires an explicit state read or initialisation before further advancement.
Private JSON downloads retain actual observed receipts and known controls;
they are not native checkpoints. Python-only accounts can save controls,
while compiled execution is explicitly unavailable.

```sh
npm run test:cov:ssgf
NEXT_PUBLIC_API_BASE= npm run build
npm run test:e2e:ssgf-real
FLUCTARA_SSGF_RUNTIME_PYTHON=.venv-ci-py3.11/bin/python FLUCTARA_SSGF_NATIVE_EXPECTED=false npm run test:e2e:ssgf-real
```

Source tests use actual compiled and distinct Python-only backend accounts,
SQL and Chromium. The Python-only executable can also be selected through
`FLUCTARA_SSGF_PYTHON_ONLY`. Static browser tests forward actual REST and
WebSocket traffic. Each owned fixture removes its disposable bootstrap and
stores at graceful shutdown; source coverage does not authorise publication.

### ARSIS editorial listening

`/arsis`, under Listen and Discover, provides the declared goal/protocol catalogue,
source-labelled editorial suggestions, explicit account preference save/restore,
raw binaural/isochronic tone playback using existing listening admission, and
separately submitted metadata/subjective ratings. Source-separated statistics
retain unknown means and valid zeros. English/Slovak controls follow the shell.
See the [ARSIS workspace guide](docs/arsis-workspace.md) for usage and recovery.

```sh
npm run test:cov:arsis
NEXT_PUBLIC_API_BASE= npm run build
npm run test:e2e:arsis-real
```

These local tests use actual backend accounts, SQL and Chromium Web Audio.
Publication and hosted availability require separate release authorisation.

### Single-neuron workspace

`/neuron-model`, also in Create & explore and Discover, uses the actual
authenticated LIF API for synthetic single-neuron simulation, frequency grids
and fixed-input comparisons. The interface follows English/Slovak preferences.
Explicit save/reload/delete uses the existing account SQL/privacy lifecycle.
The full uint64 seed is held as decimal text and encoded as exact numeric JSON
for the API; result exports contain decimal string seeds and actual controls.
No brain signal is measured and no audio/device stimulus is produced.

Build with the same-origin API default, then run the named actual desktop/mobile
workflow against isolated local accounts and SQL stores:

```bash
NEXT_PUBLIC_API_BASE= npm run build
npm run test:e2e:neuron-model-real
```

The test harness forwards `/api/` to the real loopback backend while preserving
the static export's CSP. It does not intercept or fabricate model responses.
Disposable session bootstrap stays in ignored `output/playwright/`, and must
never be published. Local qualification does not imply production availability.

The backend defaults to the sibling `../FLUCTARA` checkout, with its `.venv`
and `tests/e2e/serve_lif_runtime.py`. Set `FLUCTARA_E2E_BACKEND_ROOT` to use another
qualified checkout. The named client/component/page coverage command uses real
HTTP and a separate OS-assigned loopback port, SQL store and disposable accounts
for each test file; it preserves parallel execution and requires 100% coverage
on the seven workspace modules:

```bash
pnpm test:cov:neuron-model
```

CI checks current backend `main` for model integration, recording the resolved
commit before installing its hash-locked Python runtime. This compatibility
check is separate from the existing pinned EDF replay backend. The private
checkout is restricted to pushes and pull requests from this repository;
an unauthorised fork cannot qualify real model integration. The named desktop
and mobile model workflow runs on pushes. Release verification must check the
recorded backend commit against the intended paired release; a moving `main`
reference alone does not establish that pair.

The static build excludes the unused Next.js Pages Router bootstrap before
making the service-worker digest. `scripts/prune-unused-pages-runtime.mjs`
requires the real App Router build manifests and refuses an active Pages app,
custom Pages route, or any exported filename/hash reference to a candidate.
Its dedicated tests use the actual compiled export and original generated
chunks; `npm run web:gate:self-test` runs these after a successful build.
The existing artifact budgets remain unchanged.

Use `src/lib/api.ts` for backend calls. Use the existing page test pattern for every new product screen. Do not fabricate data to close parity gaps; render honest empty or unavailable states when the backend does not expose a real engine yet.

### Calibration passport

`/calibration`, under Account, keeps one revisioned calibration passport per
account through `GET`, `POST` and `DELETE /api/v1/calibration/passport`. It runs
three listening checks on the current output device: a headphone check (left,
right, then both ears in opposite phase, which reveals a mono downmix), an
adaptive hearing-threshold staircase per ear at 1000, 2000, 4000 and 500 Hz,
and an optional tinnitus pitch and loudness match. Probe tones never exceed
−20 dB re full scale. Thresholds are relative to the named device, not an
audiogram, and the page says so. A tone the listener cannot hear at that
ceiling is reported as unsettled instead of being stored.

Each save is a new revision against the revision the page read. Components the
page does not measure, including the server-measured alpha frequency and
breathing resonance, are carried forward unchanged; the server alone writes
those. Saving needs the personalisation choice, and the page links to Privacy
and data when it is missing. The response parser refuses unknown fields,
provenance values and inconsistent anchor flags.

The page also links the passport to one of the account's instrument-measured
display profiles (`GET /api/v1/capabilities/visual-calibrations`). Expired
profiles cannot be linked; the link records the profile's measurement time and
names the exact profile revision (`visual.sha256:<digest>`) as its source, and
the server refuses a profile the account does not own.

Other pages use the passport only when the user asks: the gamma, HRV and
tinnitus renders on `/protocol-audio` show the stored tinnitus match or
resonance breathing rate (with its provenance and date, and only inside the
field's bounds) next to a "Use this value" button, and `/breathe` lists a
"Your resonance breathing" pattern (equal inhale and exhale at the stored rate)
without selecting it. Neither changes a value on its own, and an unreadable
passport leaves both pages as they were. The app does not yet run the EEG
measurement behind the alpha-frequency anchor.

The resonance breathing test on `/calibration` produces the other anchor. It
connects a Bluetooth heart-rate strap through Web Bluetooth (the shared sensor
bus decodes the beat-to-beat intervals), starts the breath pacer's sweep
(`POST /api/v2/breath-pacer/resonance/test/start`: one minute at 6 breaths per
minute, then two minutes each at 3 to 8), paces each stage with the inhale and
exhale the server prescribes (`GET …/test/{id}`), and sends the intervals in
five-second batches (`POST …/test/{id}/hrv`). Heart beats need the biometric
choice: without it the server refuses the first batch (403
`privacy_choice_required`), and the page stops the run, keeps the strap
connected and links to Privacy and data. The server scores each rate and, when
every rate was scored and the account also holds the personalisation choice,
records the best one in the passport as `measured_hrv_sweep`; the page then
says whether that happened. Stopping cancels the run and disconnects the strap,
and an answer arriving after a stop is ignored.

Protocol renders on `/protocol-audio` also read the passport's hearing
thresholds and headphone check. When a tone was measured in both ears and the
ears differ by at least 6 dB, the panel offers "Balance my ears": a peaking cut
of the better ear by the difference (at most 12 dB, one octave wide) in the
shared player's per-ear chain, so the two ears hear a binaural layer at the
same sensation level. It never boosts, it is off until ticked, and it is offered
only while the personalisation choice is granted (otherwise the panel says so).
A headphone check that found a mono downmix raises a warning on binaural
renders.

`/plans` and `/studio` show a compact summary of the passport (measured anchors,
hearing thresholds, headphone check, resonance rate, display link) with a link to
`/calibration`, and the onboarding completion screen links there too. When the
passport holds an alpha frequency measured from EEG or entered by the listener,
`/plans` offers to tune the selected plan's alpha scenes (binaural beats and
isochronic pulses from 8 to 13 Hz) to it; the option is off until ticked and
nothing else in the plan changes. The studio's quick render offers the same value
as the binaural beat or isochronic pulse, filled in only when you press the
button.

```bash
pnpm test:cov:calibration
```

## COSMOS chart readings

Sky and Natal chart offer on-demand traditional readings of a selected body's
placement and of supported aspects. Prose is labelled as cultural tradition;
related Learn entries provide evidence classes and citations. Missing content
is stated, and changing the chart clears the previous reading. See the
[chart-reading guide](docs/cosmos-readings.md) for supported vocabulary, privacy
boundaries and real browser/API verification.

## Membership and billing

The membership page and navigation share the caller-bound `/api/v1/membership/capabilities`
projection. Current plan includes valid operator grants and paid entitlements.
The paid subscription is displayed separately so its renewal and cancellation
remain available when a higher grant supplies access. Completed billing actions
refresh the shared projection; unavailable membership disables new purchases and
provides retry. Plans already covered by effective membership are not offered as
upgrades. Bought programme files retain their separate purchase authorization.

## Browser sessions and local data

Authenticated API calls, including account hydration and security settings, rotate
an expired access cookie at most once. Cookie issuance, rotation, registration,
password reset and revocation share an origin-wide browser lock. This includes
password, MFA and passkey login, and both logout modes. A delayed 401 can reuse a
completed rotation but cannot trigger a retry under a newly logged-in account.
Open tabs recheck the actual cookie session after transitions; stale observations
cannot overwrite newer ones. A read overtaken by a later transition reads again, and a
transition made while no view was listening is observed when the next view mounts. A nonpersonal session generation remains in local
storage for this coordination. Session transitions require Web Locks over HTTPS.
A finite API operation has a 15-second budget for request dispatch, session
coordination, an authentication retry and the final response body, including
finite raw responses. A privacy export has 15 seconds to reach successful
headers, then times out after 15 seconds without receiving bytes. A caller's
cancellation continues to abort reads after headers arrive. Media and live
sockets use their dedicated transport lifetimes.
A session transition is recorded only after the server answers a cookie route, since
only a response can change cookies. Failed logout retains CSRF state for retry; a
refused logout triggers cookie verification. If the network fails before response
headers arrive, the UI reports an unconfirmed sign-out. An observed cookie
response can still trigger verification when its body times out.

History synchronization queues and device identities are keyed by authenticated
account. Switching accounts resets the mounted history panel; unowned legacy
queues are not assigned to the new account. Privacy controls explicitly remove
preferences, unsynced notes and the offline shell cache. They also remove the
tab's session-storage record of unresolved render IDs and request fingerprints,
which lets a reload resume a queued render; it holds no audio or render settings,
and files already generated remain under Retained renders. Clearing notes invalidates
older pending writes and resets mounted drafts across tabs; when that, or an account
change, drops an observation being written, the history view says so. A nonpersonal clear
generation remains locally so delayed requests cannot restore erased notes.
[Web Locks](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API)
coordinate queue changes across tabs; if unavailable, offline writes and sync
report an error while online observation submission remains available. Clearing
local notes does not retract observations already sent to the server.
Each store is cleared on its own, so a store the browser refuses (for example Cache
Storage) never leaves the others in place, and the page names every store it could
not clear. After **Sign out & clear**, the sign-in page of the same tab keeps that
notice until it is dismissed or someone signs in; a sign-out the server did not
confirm clears nothing. Account deletion reports a completed deletion as completed
even when this browser could not be fully cleared, and names what remains.
Encrypted programme
files remain in Library, where **Remove local copy** removes individual downloads.
App session cookies and the bounded passwordless purchase-vault cookie have
separate purposes; app logout does not erase purchased rights.

## Studio

The authenticated `/studio` workspace exposes six existing audio generators.
It loads the actual backend request constraints from
`GET /api/v1/audio/generators` (`audio-generators.v1`) before enabling Generate.
An unavailable or incompatible catalogue offers an explicit retry. Deploy the
backend catalogue before this frontend; the previous frontend remains a
rollback option without a database migration.

Changing the editor does not relabel a completed or pending render. Results
retain original parameters, a request revision and a configuration SHA-256.
Returned stereo PCM or IEEE float WAV headers, frame count and requested format are checked
before an explicit Play or Download WAV becomes available. These are raw
generated files, not mastered ambient programmes. A failed attempt retains the
previous valid result. Cancel stops waiting and discards late responses; server
computation and existing generation accounting may already have occurred.
Drafts and results are ephemeral; navigation or an account change releases
their audio URLs. Studio adds no new membership mapping or purchase rights.

The browser regression tests in `tests/e2e/studio.spec.ts` use a short native
WAV with recorded provenance in `tests/fixtures/STUDIO.md`. Live API validation
is also necessary when qualifying server model or media-format changes.

Saved generator revisions and carrier timelines also expose [Export saved audio](docs/studio-exports.md), with owned durable jobs, explicit WAV/FLAC/MP3 quality, cancellation and verified downloads. Portable project JSON remains separate from generated audio.

[Signal visuals](docs/signal-visuals.md) optionally observe saved timeline playback and generated-audio audition. Opening visuals never starts audio. Scientific views disclose native FFT windows and units; seeded artistic scenes, static/reduced-motion controls and fullscreen preserve the existing transport. Browser-only scenes add no audio or visual export stem.

[Signal inspection](docs/signal-routing.md) maps actual native timeline connections,
authored/current parameters and saved/playing revision relationships. Search,
bounded pages and text tables support inspection without changing playback.
Temporary preview routing uses the existing validated player command.

### Closed-loop AudioWorklet workspace

Every runtime module (the WebAssembly and the five AudioWorklet modules) is checked before it runs. The build
writes `/module-integrity.json` with each module's SHA-256 (`scripts/write-module-integrity.mjs`), and
`src/lib/module-integrity.ts` compares the fetched bytes with it before `WebAssembly.compile` or `addModule`. A
missing, stale or altered module is refused, not run.

`/closedloop` offers both server-adapted macro entrainment rules over `/ws/closedloop` and a
local WebAssembly `AudioWorklet` engine (`public/closedloop-worklet.js`,
`public/fluctara_wasm_bg.wasm`, `src/lib/closedloop-worklet-engine.ts`) executing inside
`AudioWorkletGlobalScope` with lock-free `SharedArrayBuffer` SPSC ring transport (falling back to
`MessagePort` when cross-origin isolation is absent). Production pages are cross-origin isolated
(`Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`), so the
page starts on the local engine (`0.1 Hz RSA`, no `/ws/closedloop` socket) and names the reason
when it has to fall back to the server macro. The session lives in a module store
(`src/lib/closedloop-session-store.ts`) and keeps playing while you visit `/cymatics`. Supported real-time paradigms cover
slow-oscillation up-state pink-noise bursts (`SWS PLAS`), EEG theta-gamma phase-amplitude coupling
(`PAC`), and `0.1 Hz` cardiorespiratory baroreflex pacing (`RSA`). Uncalibrated Bluetooth `A2DP`
sinks and combined sensor-to-ear latencies above `40 ms` are automatically refused for sub-cycle
Tier-1 modes (`SWS PLAS` and `PAC`), and latched `ControlTrustGate` `off` states require an
explicit operator reset. All outputs are mathematical DSP and control signals, not clinical
measurements.

## Workspace reference client

`src/lib/workspace-reference-client.ts` discovers and resolves exact versioned
references through existing authenticated transport. The adjacent contract parser
checks authority, artifact, lifecycle, original hash and decimal nanosecond units;
it refuses substituted identities and unknown schemas. Source, COSMIC Lab project
and retained original IR references preserve their distinct custody owners.
Resolving an IR reference grants neither playback nor a downloadable audio file.
No shared reference cache or new project persistence is introduced. Older APIs
remain available during rollback; unavailable resolver routes must remain explicit.

## Deployment

`pnpm serve:export` and the production Caddy site (`operations/caddy/fluctara.caddy`)
compress public static text responses when requested (Caddy offers zstd and gzip). Fonts and images retain their original
bytes; API and WebSocket responses remain outside this static compression policy.
Run `pnpm test:cov:static-export` to verify negotiated responses, cache headers,
clean routes and the CLI against the compiled export.

`pnpm build` uses the Webpack production bundler to keep the complete export
within the existing JavaScript and total-byte budgets, compacts whitespace in the five audio worklets,
then finalises the service-worker manifest from the resulting bytes. Worklet
source files and their licence notices are retained; identifier mangling and
syntax optimisation are disabled. `pnpm web:gate:self-test` includes exact PCM
and message parity checks between original and packaged processors. The web
budget includes these worklets; packaging does not exclude them from the gate.

`app.fluctara.com` is a static export served by Caddy on the netcup host
(`/srv/fluctara-app/current`, a symlink to an immutable release in
`/srv/fluctara-app/releases/<UTC>`; each release carries its `DEPLOYED_SHA`).
**Always deploy with the script** — it builds with the production API base and refuses to ship a
build that is missing any route the backend links to from email (verify-email,
reset-password, unsubscribe, mail/preferences), then transfers an immutable
release, checks it byte for byte, activates it atomically, verifies the live
routes and that the live `/DEPLOYED_SHA` names the commit just released, and restores the previous
release if a check fails (`pnpm test:deploy-source` runs the whole flow against a disposable host). This is what prevents the frontend from drifting
behind the backend (which on 2026-06-29 broke real email verification):

```bash
TMPDIR="$release_scratch" FLUCTARA_RELEASE_SHA="$release_sha" ./deploy.sh
```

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
volume (Samsung on the workstation or SAS on ML350). The script resolves the
path and refuses root-backed or nonpersistent filesystems before it builds.

Overridable via env: `NEXT_PUBLIC_API_BASE`, `FLUCTARA_APP_URL`,
`FLUCTARA_FRONTEND_HOST`, `FLUCTARA_FRONTEND_DIR`, `FLUCTARA_FRONTEND_RELEASE_ROOT`,
`FLUCTARA_SSH_KEY`, `FLUCTARA_CADDY_SITE`.

After adding or renaming any page the backend emails link to, update
`REQUIRED_ROUTES` in `deploy.sh` and redeploy.

The production build disables Webpack caching after repeated warmed builds failed while hashing cached contexts. `pnpm build:config:test` runs the installed production compiler twice against the real appearance entry and verifies complete options are preserved. This affects build caching; the existing static asset and browser performance limits still apply.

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
