<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2027 Miroslav Šotek. All rights reserved.
© Code 2020–2027 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Workspace guide
-->

# Workspace guide

What each workspace of the app does, its limits, and how to qualify it locally. The [README](../README.md) gives the overview.

## Evidence claims

Open `/evidence/claims` to submit a statement tied to a specific revision of
an owned evidence graph. Save any work you need before switching accounts.
The page discards unfinished submissions and corrections, closes history and
review dialogs, and requests the new account’s claims and review queue.
If the new request fails, previously loaded claims stay hidden. A change of
account does not undo an action the server already accepted.

Run `pnpm run test:e2e:findings-real` for desktop and mobile browser checks
against the disposable evidence service. The claim cases cover a draft and
a saved statement with an open history and correction during a failed reload.

## Together rooms

In `/session/together`, withdrawing biometric consent in Privacy settings
returns your EVS sharing choice to **Private (nobody)**. Open tabs listening
for that withdrawal clear your score and the previous room bands, then ask
the service for updated room data. The room stays open. Your self-report
sharing choice is independent. Granting consent again leaves your EVS score
private until you explicitly select a wider scope.

## Sleep and dream journal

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

The [complete journal guide](https://github.com/anulum/fluctara/blob/main/docs/manual/userguide/sleep-journal.md)
describes lifecycle, limits and recovery. The separate advanced-sleep audio
and questionnaire family is independent of this page.

Run the focused actual-cookie API/SQL/Chromium qualification locally:

```sh
npm run test:cov:sleep
npm run ui:init:test
npm run build
npm run web:gate
npm run test:e2e:sleep-real
FLUCTARA_TEST_RUNTIME_PYTHON=.venv-ci-py3.14/bin/python npm run test:e2e:sleep-real
```

The distinct Python-only installation exercises the same complete recording
workflow without the optional compiled geometry extension. The small shared
/ui-init.js applies stored appearance synchronously before paint; every
static route retains its original fonts. Build and browser budgets are fixed.

## Geometry lab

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
FLUCTARA_SSGF_RUNTIME_PYTHON=.venv-ci-py3.14/bin/python FLUCTARA_SSGF_NATIVE_EXPECTED=false npm run test:e2e:ssgf-real
```

Source tests use actual compiled and distinct Python-only backend accounts,
SQL and Chromium. The Python-only executable can also be selected through
`FLUCTARA_SSGF_PYTHON_ONLY`. Static browser tests forward actual REST and
WebSocket traffic. Each owned fixture removes its disposable bootstrap and
stores at graceful shutdown; source coverage does not authorise publication.

## ARSIS editorial listening

`/arsis`, under Listen and Discover, provides the declared goal/protocol catalogue,
source-labelled editorial suggestions, explicit account preference save/restore,
raw binaural/isochronic tone playback using existing listening admission, and
separately submitted metadata/subjective ratings. Source-separated statistics
retain unknown means and valid zeros. English/Slovak controls follow the shell.
See the [ARSIS workspace guide](arsis-workspace.md) for usage and recovery.

```sh
npm run test:cov:arsis
NEXT_PUBLIC_API_BASE= npm run build
npm run test:e2e:arsis-real
```

These local tests use actual backend accounts, SQL and Chromium Web Audio.
Publication and hosted availability require separate release authorisation.

## Single-neuron workspace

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

## Calibration passport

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

Changing accounts or withdrawing biometric or personalisation consent in
another tab resets open calibration checks and reloads the passport. If the
read fails, the page shows an error and discards the previous values.
Withdrawing biometric consent removes the alpha frequency and measured
breathing resonance while keeping separate results such as headphone checks.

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
without selecting it. Changing accounts stops the pacer and clears local
capture. Withdrawing biometric or personalisation consent stops a passport
pattern and reloads the available rate. A surviving manually entered rate
requires a fresh selection. A failed read leaves only catalogue patterns,
and an exercise already using a catalogue pattern continues uninterrupted.
The app does not yet run the EEG measurement behind the alpha-frequency anchor.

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
thresholds and headphone check. The hearing result may include a device
identifier (`output_sink_id`) or a null value. The app preserves it when
saving another component and accepts older results that omit it. The
listener still confirms the device before choosing a level. When a tone was measured in both ears and the
ears differ by at least 6 dB, the panel offers "Balance my ears": a peaking cut
of the better ear by the difference (at most 12 dB, one octave wide) in the
shared player's per-ear chain, so the two ears hear a binaural layer at the
same sensation level. It never boosts, it is off until ticked, and it is offered
only while the personalisation choice is granted (otherwise the panel says so).
A headphone check that found a mono downmix raises a warning on binaural
renders.

Withdrawing biometric or personalisation consent refreshes the passport on
`/protocol-audio` and `/vagus`. The protocol form restores the last manual
value, stops waiting for a render that used the passport and releases the
local preview of such a render. Already accepted server jobs and downloaded
files have separate lifetimes. A render playing with ear balancing or a
reduced level ceiling stops before the player drops that attenuation. A
fresh device confirmation is required for level targeting. Unadjusted manual
playback and the live vagal voice continue.

`/plans` and `/studio` show a compact summary of the passport (measured anchors,
hearing thresholds, headphone check, resonance rate, display link) with a link to
`/calibration`, and the onboarding completion screen links there too. When the
passport holds an alpha frequency measured from EEG or entered by the listener,
`/plans` offers to tune the selected plan's alpha scenes (binaural beats and
isochronic pulses from 8 to 13 Hz) to it; the option is off until ticked and
nothing else in the plan changes. The studio's quick render offers the same value
as the binaural beat or isochronic pulse, filled in only when you press the
button. Changing accounts clears the studio and loads the new account’s
passport. If that read fails, the studio offers no previous frequency.

Changing accounts also clears the calibration shown on `/plans`. If the new
passport cannot be read, the tuning option stays hidden. Withdrawing biometric
or personalisation consent clears the tuning choice and reloads the passport.
A plan that used the personal frequency stops, even during startup or after
you navigate away. A plan playing its original frequencies keeps playing.

When Studio receives a biometric or personalisation withdrawal from another
tab, it refreshes the passport and discards the quick render if you used the
alpha button in that draft. This cancels pending rendering and releases the
local result. A manual draft that never used the button and open project
edits stay in place. Files already saved outside the app remain on the device.

```bash
pnpm test:cov:calibration
```

## COSMOS chart readings

Sky and Natal chart offer on-demand traditional readings of a selected body's
placement and of supported aspects. Prose is labelled as cultural tradition;
related Learn entries provide evidence classes and citations. Missing content
is stated, and changing the chart clears the previous reading. See the
[chart-reading guide](cosmos-readings.md) for supported vocabulary, privacy
boundaries and real browser/API verification.

## Membership and billing

The membership page and navigation share the caller-bound `/api/v1/membership/capabilities`
projection. Current plan includes valid trials, paid plans and operator grants.
The page shows the subscription separately, so the member can still manage
it when a higher grant supplies access. A trial shows its end date in the
browser's time zone. If the date is missing or invalid, the page says so.
Completed billing actions refresh the shared projection. If the plan cannot
be read, the member can retry and new purchases stay disabled. Plans already covered by effective membership are not offered as
upgrades. Bought programme files retain their separate purchase authorisation.

Members manage a trial or a paid plan on their own page at Polar.
Both the plan cards and Open your page at Polar request a new short-lived
address from `POST /api/v1/billing/portal`.
The page follows it only to Polar's own sites and never stores it. A cancelled
plan shows the day until which access lasts, in the time zone of the browser.
When the account became a member elsewhere meanwhile, the server refuses a
second purchase and the page shows the running membership. The terms of sale,
the statutory rights and the server's withdrawal form are linked at the end of
the page.

The page reads the plan and the payment together: when its window receives the
focus, when the connection returns, and when the plan has to be confirmed again,
at least once a minute. The payment and its buttons stay in place meanwhile, and
a new purchase waits for both answers. When the payment cannot be read, the page
hides it, says why and offers a retry.

The client encodes checkout and saved preset identifiers as single URL path
segments. To verify this with the disposable backend, run
`pnpm test:e2e:chains-real --project=c5-demo-membership` after building the
static export. The browser checks demo mode before starting checkout, reads
the subscription after activation and cancellation, and verifies that a
different identifier cannot activate the pending checkout or delete the saved
preset. The test uses the account lifecycle runtime and its local mail sink.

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

History synchronisation queues and device identities are keyed by authenticated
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

Saved generator revisions and carrier timelines also expose [Export saved audio](studio-exports.md), with owned durable jobs, explicit WAV/FLAC/MP3 quality, cancellation and verified downloads. Portable project JSON remains separate from generated audio.

[Signal visuals](signal-visuals.md) optionally observe saved timeline playback and generated-audio audition. Opening visuals never starts audio. Scientific views disclose native FFT windows and units; seeded artistic scenes, static/reduced-motion controls and fullscreen preserve the existing transport. Browser-only scenes add no audio or visual export stem.

[Signal inspection](signal-routing.md) maps actual native timeline connections,
authored/current parameters and saved/playing revision relationships. Search,
bounded pages and text tables support inspection without changing playback.
Temporary preview routing uses the existing validated player command.

### Closed-loop AudioWorklet workspace

Every runtime module (the WebAssembly and the AudioWorklet modules) is checked before it runs. The build
writes `/module-integrity.json` with each module's SHA-256 (`scripts/write-module-integrity.mjs`), and
`src/lib/module-integrity.ts` compares the fetched bytes with it before `WebAssembly.compile` or `addModule`. A
missing, stale or altered module is refused, not run.

`/closedloop` offers both server-adapted macro entrainment rules over `/ws/closedloop` and a
local WebAssembly `AudioWorklet` engine (`public/closedloop-worklet.js`,
`public/fluctara_worklet_wasm_bg.wasm`, `src/lib/closedloop-worklet-engine.ts`) executing inside
`AudioWorkletGlobalScope` with lock-free `SharedArrayBuffer` SPSC ring transport (falling back to
`MessagePort` when cross-origin isolation is absent). Production pages are cross-origin isolated
(`Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`), so the
page starts on the local engine (`0.1 Hz RSA`, no `/ws/closedloop` socket) and names the reason
when it has to fall back to the server macro. The session lives in a module store
(`src/lib/closedloop-session-store.ts`) and keeps playing while you visit `/cymatics`.
Readings arrive up to 25 times a second. The page redraws for them at most four times a second, so
that a slow computer can still open another page. A decision of the safety supervisor about the
light or its state is shown at once.
Each Bluetooth or serial connection must finish pairing and replace its previous
session before samples can affect the display, safety checks, worklet or server.
Leaving the page cancels pending pairings opened there. Stopping the loop, signing
out or withdrawing consent also cancels pending replacements. If a browser chooser
stays open, its late selection is discarded.

Supported real-time paradigms cover
slow-oscillation up-state pink-noise bursts (`SWS PLAS`), EEG theta-gamma phase-amplitude coupling
(`PAC`), and `0.1 Hz` cardiorespiratory baroreflex pacing (`RSA`).

`SWS PLAS` starts silent. A sleep gate reads the slow-wave EEG and lets the bursts
sound after 60 seconds of steady deep-sleep (N2/N3) waves. Waking waves, an
accelerometer reading of 0.15 g or more away from rest, or a signal it cannot read
stop them at once. They come back after a pause of 30 seconds and another steady
minute. A replugged sensor, a trust reset and another sampling rate start the minute
again. The demonstration follows the same rule. The gate is signal processing, not a
medical judgement of sleep.

Choosing wired headphones does not measure their latency. In Instrumentation,
the configured preset, measured output delay and worklet actuation delay are
separate readings. If there is no valid output measurement for the selected
route, the panel shows `Unmeasured` even while the worklet runs.

Tier-1 modes (`SWS PLAS`
and `PAC`) require a measured route. The combined sensor and audio delay may be at
most `40 ms`. For example, a `36 ms` output delay and a `4 ms` sensor delay meet
this limit. Acoustic loopback calibration has a separate requirement. Its round-trip
upper bound must be **below** `40 ms` even when the sensor delay is zero. An
explicit Bluetooth `A2DP` route cannot qualify for Tier-1.

A latched `ControlTrustGate` `off` state requires an explicit operator reset.
Switching outputs, including during startup, discards the
previous numeric delay and transport hints. Confirm the new route or use a valid
calibration for that device before resuming Tier-1 playback.
All outputs are mathematical DSP and control signals, not clinical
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

## Geometry, atlas and coherence

At `/sacred-geometry`, choose a mode and pattern. In the thirteen-fold
pattern, toggle a numbered petal to switch between a filled petal and an
outline. Start the session for motion at the browser refresh rate, subject
to frame checks and device speed. Reduced motion, chosen in the system or in
the application, keeps the image still.
The field uses WebGPU, WebGL2 or a local canvas fallback. The app checks
luminance, red fraction and the spatial pattern before displaying each
frame. If it withholds the image, you can still stop the session.
Render the WAV separately and use the audio controls to listen.

At `/body-atlas`, select a chakra or one of sixteen model layers. The
meridian clock uses the time zone saved in the account, then the browser
zone. Select a window to preview it and return to the current hour to
resume the clock. The atlas describes symbolic traditions. It does not
collect body data or give personal advice.

At `/coherence`, start a simulation and advance it over HTTP or WebSocket.
A manual value requires the biometric privacy choice, even for zero. The page
asks for the stored choice first, so without it the value is not sent. The
result always describes a model. Disconnecting closes the socket; the page says
so when the server or the network ends it. Stop the session to end the stored
run.
