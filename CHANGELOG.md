<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2027 Miroslav Šotek. All rights reserved.
© Code 2020–2027 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Frontend changelog
-->

# Changelog

This changelog starts on 2026-11-18; earlier changes are recorded in the Git history.

## [Unreleased]

## [0.5.5] — 2027-01-02

The membership page shows when a trial ends and leads to the member's own page at Polar.

### Before you upgrade

- It pairs with version 0.5.5 of the backend.

### Fixed (2027-01-01 — Trial membership)

- The membership page now shows when a Polar trial ends. Members can
  cancel the trial or open their own page at Polar to change plans
  without starting a second checkout.

## [0.5.4] — 2027-01-01

The browser engines hold slow-wave cues behind their own sleep gate, and an EEG gap of more than two seconds begins
the minute of steady deep sleep again.

### Before you upgrade

- Slow-wave cues pause for at least 60 seconds after the EEG was away for more than two seconds, also while another
  sensor goes on.
- It pairs with version 0.5.4 of the backend.

### Changed (2027-01-01 — Engines with the default sleep gate)

- The browser engines keep a sleep gate in front of slow-wave cues themselves.
  The app attaches its gate as before. A pause of more than two seconds in the
  EEG now begins the minute of steady deep sleep again, also while another
  sensor goes on. Until now the cues went on in that case.

## [0.5.3] — 2026-12-31

Slow-wave cues (SWS PLAS) wait for measured deep sleep. Before, they sounded as soon as a slow wave was
measured. The engines are built with Rust 1.101.0.

### Before you upgrade

- Slow-wave mode is silent for the first 60 seconds of steady deep-sleep waves, in the demonstration too. The
  page says why.
- It pairs with version 0.5.3 of the backend.

### Added (2026-12-31 — Repository domain descriptor)

- Added `repository-domain.json` and its closed JSON Schema describing the
  application boundary, consumed API ledger, WebAssembly provenance, Node
  tooling contract, and first-party data-handling boundary.

### Changed (2026-12-31 — Rust 1.101.0)

- The WebAssembly engines are built with Rust 1.101.0 and are slightly smaller.
  Their JavaScript interface has not changed.

### Fixed (2026-12-31 — Sleep gate of slow-wave cues)

- Slow-wave cues (SWS PLAS) in the browser played as soon as a slow wave was
  measured, without a check that the person sleeps deeply. They now wait for 60
  seconds of steady deep-sleep waves. Waking, movement or a signal that cannot be
  read stops them at once.
- The panel says why there is no sound yet.

## [0.5.2] — 2026-12-31

A small release beside version 0.5.2 of the backend, which repairs the sign-in with a passkey. The
closed-loop page no longer shows an estimated audio delay as if it had been measured.

### Before you upgrade

- Install version 0.5.2 of the backend first: it holds the security repair for passkeys.

### Security (2026-12-31 — markdown-it behind the documentation)

- Raise markdown-it to 14.5.0 (GHSA-h3w3-h3f6-6jhg). It renders the guide of the
  source code. The application does not contain it.

### Fixed (2026-12-30 — closed-loop audio)

- The closed-loop page now distinguishes the combined delay limit of 40 ms
  from the loopback calibration requirement of less than 40 ms. The wired
  output option no longer implies a measured delay before calibration.
- Instrumentation keeps the measured output delay separate from the worklet's
  actuation time. An unmeasured route no longer shows an estimate as a reading.

### Fixed (2026-12-30 — Python requirement locks)

- The refresh command now keeps the licence headers of the web checks.
  Bandit and Scriv read the new versions of their shared dependencies
  in the same run. Preflight and the specialised CI shard check the
  refresh offline using local wheels.

## [0.5.1] — 2026-12-30

A release of repairs beside version 0.5.1 of the backend. The Devices page says for each model how it
connects, what its account needs and which terms apply, and it finds a board by its ID. The device map
shows front and back relief of the body with a key for every layer, and the Human Holonomic Atlas shows
both reference bodies at one scale. The sign-in page no longer reports a refused passkey when nobody
tried to sign in. No device has been verified on hardware yet.

### Before you upgrade

- Install version 0.5.1 of the backend first. The access notes of the Devices page come from it; with an
  older one the page works without them.
- The signatures of the export come from the workflow `static-signatures.yml`. `docs/operations/WEB_RESILIENCE_RUNBOOK.md`
  shows how to verify them.

### Fixed (2026-12-30 — browser sensors)

- The Devices page now clears the connection warning when a paired sensor
  reconnects. Other messages from the server stay visible.

### Added (2026-12-30 — device catalogue)

- Search the Devices page by model, map label, signal, transport or BrainFlow
  board ID. Check connection requirements and dated sources beside each model.
- Separate labels show whether a board has a local adapter and whether its
  recordings can be replayed. Layouts without a device have no pairing controls.
- The two Polar and two Movesense cards name the signal sampled at the
  displayed rate. The H10 card, for example, labels 130 Hz as ECG sampling.
- Choosing a model from the body map clears the search and focuses its card.
- Polar, Muse, OpenBCI and standard Bluetooth cards link to the matching
  browser controls. Opening a link never starts pairing.

### Security (2026-12-30 — development tools)

- Raised minimatch behind the TypeScript linter to 11.0.31. It closes
  GHSA-j45f-28x4-x885, where the time to read a pattern grows with the square
  of its length. The application does not contain the package.

### Fixed (2026-12-29 — shared actuation examples)

- The app's contract tests now use the same policy name and intent digest as
  Python and Rust. A byte comparison catches future differences in the examples.

### Changed (2026-12-29 — anatomical reference views)

- Devices shows distinct front and back relief. A colour key identifies
  each reference layer. The optional body outline keeps the peripheral nerves
  in context and switches off during depth inspection.
- The Human Holonomic Atlas shows both HuBMAP references at the same scale,
  with links to the source models. Pointing to a structure or focusing its name
  highlights it in each reference that contains it.

### Fixed (2026-12-29 — calendar checks)

- Check the next week of the account's audio schedule and verify the hour shown
  in the body atlas even when the hour changes while the page loads.
- The API client test creates a qualification draft with a future expiry and
  checks that the server returns the same instant.

### Changed (2026-12-29 — development tools)

- Raised knip to 6.59.0 and Stryker to 10.3.0. Neither is part of the
  application.
- Raised hadolint to 2.19.0 and python-debian, which the licence check uses,
  to 1.2.0.
- Removed the exception that let markdown-it 14.4.1 in before it was a day old.

### Fixed (2026-12-29 — membership period check)

- The membership tests wait for both the payment and the current plan.
  They check the local date when the plan renews or ends and verify that
  Premium access continues through the paid period after cancellation.
- The same tests now wait for the page to enable a plan change before
  clicking it, including when two tabs refresh at different times.

### Fixed (2026-12-29 — sign-in page)

- The sign-in page no longer says that a passkey was refused when nobody tried
  to sign in. It offers saved passkeys in the background, and some browsers
  refuse that offer. A refusal after a click is still shown.

### Changed (2026-12-29 — release provenance)

- The job that attests a release does only that. It takes the compared export, checks its digests and writes the provenance. The Sigstore signatures moved to the separate workflow `static-signatures.yml`, which has no permission to attest. A verification of the signatures names that workflow; the runbook says which name the releases up to 0.5.0 carry.

## [0.5.0] — 2026-12-28

A release about memberships and measuring devices. The pages say which plan a tool needs, and
members change a running plan on their own page at Polar. The interface links to the withdrawal form
and to the terms of sale. The device map shows the sites of more headsets, with controls for more
EEG boards, and the 3D body turns more smoothly. Three new pages explore geometry, body traditions
and coherence. A first visit loads the page before the copy for use without a connection. None of the
newly added devices has been verified on hardware yet.

### Before you upgrade

- Install version 0.5.0 of the backend first. The membership page asks it for the present plan and for the
  page at Polar, and the footer links to its withdrawal form.
- Tools of a plan show the plan they need instead of an error. Stored entries stay readable, and can be
  exported and deleted, on every plan.
- `deploy.sh` stops before the build until `FLUCTARA_FRONTEND_HOST` and `FLUCTARA_SSH_KEY` name the web
  server and its key file.

### Fixed (2026-12-28 — Session checks and records)

- The session page checks expiry while open and again when you compile.
  Refreshing the checks cancels pending work. Switching accounts clears the
  previous setup and prevents queued updates from following you.
- Completed records retain the original sensor confidence, qualification and
  revision numbers when the setup changes. You can still export the record
  after the setup leaves the catalogue. The export format stays the same.

### Fixed (2026-12-28 — sleep journal privacy)

- Check consent before sending personal sleep, dream or recall entries. Clear drafts and reports on withdrawal and keep clock settings and learning plans available.

### Fixed (2026-12-27 — Organ links in the Devices view)

- You can move between an organ link and the comparison controls
  without downloading an open model again. Closing the 3D view or
  losing its graphics context cancels the selection and releases the
  references.

### Fixed (2026-12-27 — Calibration in the Devices view)

- The 3D view can release unused coordinates after you replace a
  calibration file or try to load an invalid one. The active profile
  stays available while you inspect the model.
- Selecting another structure while the same reference loads reuses
  the download. If it fails, you can select the reference again.

### Fixed (2026-12-27 — Body map orientation)

- The Devices map now shows the three wrist sites and the posture marker
  from behind. Ear and wrist markers sit inside the outline. Turning the
  figure keeps sensors on the same side of the body as in the 3D viewer.
  The audio and tactile paths clear the head and wrist controls.

### Fixed (2026-12-27 — Selecting sites in the 3D feedback view)

- Select a sensor or output by tapping its name beside the 3D body.
  The camera and cut stay in place when the selection changes.

### Changed (2026-12-27 — 3D volume preparation)

- Skip empty space when smoothing the skin and reuse distances within each
  cross section. The viewer prepares the same skin, airway, circulation
  and nerve layers with smaller temporary buffers.

### Fixed (2026-12-27 — Respiration belt)

- The map now uses belt and effort channels from the selected Web Serial
  stream. Heart intervals, estimated breathing rates and other channels
  cannot light the belt or hide a refusal. The local input remains visible
  when the catalogue lists Spire as a planned device.

### Fixed (2026-12-27 — Breath Pacer input in the device map)

- Trace either the respiration belt or the microphone through the 2D and 3D
  views. Keep both choices visible in the diagram and stop the whole
  demonstration if either input is refused.
- Separate the paths on the five feedback diagrams so the signal stays
  clear of other sensor markers and enters the controller at its edge.
- Keep nearby markers separate, distinguish simulated pulses from live
  signals, and let readers select a site from the interface inventory.

### Changed (2026-12-27 — tests with connections that really break)

- The tests of sign-in, sign-out and downloads over a lost connection use a real
  server that breaks the connection, before an answer and in the middle of one.

### Changed (2026-12-27 — the deployment asks for the server and its key)

- `deploy.sh` has no built-in web server or key file any more. It takes both from
  `FLUCTARA_FRONTEND_HOST` and `FLUCTARA_SSH_KEY`, and stops before the build with
  a sentence that names the missing one.

### Fixed (2026-12-27 — the language of a page for screen readers)

- Pages and parts that exist in English only are marked as English. With another
  interface language a screen reader read them with the sounds of that language.

### Changed (2026-12-27 — tests of the live coherence connection)

- A test now counts the connections that the browser opens and proves that the
  coherence page opens none before you have allowed the processing of readings,
  and none when you leave the page while your choice is checked.

### Fixed (2026-12-27 — the payment follows the plan)

- The membership page shows a payment made in another tab together with the new
  plan, without a click or a reload.
- The payment and its buttons stay in place while the plan is read again.
- After an action that succeeded, a membership that cannot be read is reported
  as such, not as a failure of the action.

### Changed (2026-12-27 — the offline copy waits for the page)

- The first visit loads the page before the copy for use without a connection.
  The browser used to ask for all files of the copy while the page was still
  loading. It now stores them in small groups once the page has loaded.
- A visit that ends early keeps what has arrived, and the next one goes on from
  there. Until the copy is whole, some pages do not open without a connection.
- After an update the former copy answers without a connection until the new one
  is whole, so one page never mixes two versions.
- The browser stores only the offline page when it saves data.

### Fixed (2026-12-27 — a refused request says what helps)

- When the server refuses a request without a reason, every page says what a
  person can do, such as signing in again or trying again in a few minutes. It
  no longer shows a line such as "Request failed (503)".
- An answer that carries only a code or a list for the program is no longer
  shown as raw JSON; the page uses its own sentence.
- Starting to listen while a gateway answers without JSON no longer shows the
  error of the JSON parser.

### Fixed (2026-12-27 — the page says when a session has to be started again)

- When a running session stops taking readings from a sensor for good, the
  sensor panel says so beside the sensor and asks for a new start. Until now it
  showed "Awaiting first admitted SignalFrame…" without an end.

### Fixed (2026-12-27 — Devices anatomy guide)

- List the layers, sensor sites and calibration identifier for each whole-body
  reference. Explain how to restore profiles saved before surface EMG.
- Include the nerves pack in the download size and distinguish its credits
  and licence from the other packs.

### Changed (2026-12-27 — version rules that no package needs)

- Three rules that raised old versions of js-yaml and undici are gone. No
  package asks for those versions any more, and the installed versions stay the
  same.

### Security (2026-12-27 — documentation tool)

- The tool that builds the guide site uses markdown-it 14.4.1. This release
  repairs a slow reading of link labels. The delivered application does not
  contain it.

### Fixed (2026-12-27 — consent, stillness and lost connections)

- The coherence page no longer sends a typed value before you have allowed
  the processing of readings.
- The geometry stands still when you reduce motion in the application, and
  keeps saying why an image is missing.
- Coherence, geometry, SSGF and the image that follows a sound say when their
  live connection ends, or which plan it needs.

### Changed (2026-12-27 — safety texts)

- The notes about what a page can and cannot show stay in English on the
  Slovak pages of ARSIS, sleep, SSGF, progress, findings and the neuron
  model, until a translation is reviewed. They are marked as English for
  screen readers.

### Fixed (2026-12-27 — keyboard and screen readers)

- The coherence page keeps the keyboard focus on its button after a session
  starts or stops, and a screen reader says whether a session runs.
- Screen readers name the answer buttons of the cognitive tasks, the colour
  swatches of the geometry and the options of the video export.

### Fixed (2026-12-27 — live readings)

- A running closed loop redraws the page at most four times a second for its
  readings. On a busy computer the redraws, one for each reading and up to 25
  a second, could keep a click on another page waiting for minutes. A decision
  of the safety supervisor about the light or its state is shown at once.

### Fixed (2026-12-27 — membership page)

- The end of a paid period and the day of an invoice follow the time zone of
  the browser.
- Going back from the payment at Polar shows the new plan and leaves the
  buttons usable.

### Fixed (2026-12-26 — CT surface review)

- The atlas viewer rejects noncanonical Base64 surfaces and missing or
  impossible component counts before showing the map. Each count must be
  a positive integer within the number of boundary voxels on that surface.

### Changed (2026-12-26 — Interface language)

- The language setting explains when the English text takes precedence
  and which information requires a reviewed translation.
- The consent controls, protocol contraindications and haptic safety
  checklist identify their English text and request no automatic translation.

### Changed (2026-12-26 — Changing a paid plan)

- Members change a running plan on their own page at Polar. The new plan
  replaces the present one, so nobody pays for two plans at once.
- A cancelled plan shows the day until which access lasts, and the cancel
  button disappears once the cancellation is recorded.

### Changed (2026-12-26 — What a plan includes)

- The membership page names what each plan adds. An expert mode, which never
  existed, is no longer listed, and Enterprise shows the address where its terms
  are agreed.
- A page whose tools need another plan says so and links to the plans. Own
  entries stay readable, exportable and removable.
- The session history says how many older records are kept beyond the history
  that the plan shows.

### Fixed (2026-12-26 — Safety and consent in the Slovak interface)

- Listening guidance, audio sharing choices, biometric consent notices
  and overnight cue warnings use the English source pending review.
  The surrounding controls remain available in Slovak.

### Added (2026-12-26 — Synchroni and OB map sites)

- Find six BrainFlow recording models on the scalp map. Sync-Trio,
  Sync-Octo and OB3000 also appear at the chest for their ECG input.
  These recordings cannot activate live telemetry.

### Added (2026-12-26 — Geometry, symbolic atlas and simulation)

- Explore six geometry patterns and their audio presets, look up symbolic
  correspondences on the account clock, or step through a coherence
  simulation with optional manual input.

### Added (2026-12-26 — Withdrawal link)

- The membership page links to the terms of sale, the statutory rights and the
  form for a withdrawal from the contract.

### Changed (2026-12-25 — Shading of the body volume)

- In the 3D view of the body the skin on its own is drawn more opaque.
  With inner layers shown it is more transparent, and the outline of
  the body stays visible in both cases. The light on the skin has more
  contrast.

### Fixed (2026-12-25 — depth inspection on small screens)

- Inspect depth keeps the crosshair on the screen when the list of layers wraps to several lines.
- The expanded anatomy keeps its controls on one line on a phone held sideways, beside the state of the selected signal.

### Fixed (2026-12-25 — Device disconnect and account changes)

- A confirmed disconnect removes the device from the list and body map
  even if the next status request fails. Other signals keep their deadlines.
- A delayed status response from a previous account no longer triggers
  a request for the current account's latest frame.

### Fixed (2026-12-25 — Concurrent device readings)

- The body map and device list show concurrent streams independently.
  Each signal expires even if the next status request fails. Older servers
  still use the latest data endpoint.
- A slow pulse frame no longer delays other readings. The 3D view
  switches to an illustrative pulse when the interval expires and
  labels replayed intervals as simulated.

### Added (2026-12-25 — OpenBCI Ganglion over native Bluetooth)

- Select the firmware 3 board by its exact BLE address. Assign the four
  inputs to EEG, ECG, EMG or EOG. The serial dongle and browser have
  separate controls. Physical verification is pending.

### Fixed (2026-12-25 — Heart-rate source names)

- Generic Bluetooth straps and Movesense HR2 and Flash can light the
  heart-rate site from measured readings. Only beat intervals drive
  the pulse. The map uses the catalogue identifiers for Dexcom and Garmin.

### Added (2026-12-25 — Mentalab Explore electrode controls)

- Select a paired Mentalab Explore or Explore+ by its classic Bluetooth
  address on a local installation. The form checks the physical input
  number against the selected recorder before sending a connection request.
- Choose EEG, EMG or ECG per input. The body map follows the recorded
  electrodes. Moving the recorder alone leaves the head marker idle.

### Added (2026-12-25 — NeuroPawn Knight USB controls)

- Select the USB serial port and check the packet length before enabling
  eight EEG inputs on Knight or Knight IMU. The map shows scalp activity
  only when that recorder supplies EEG. Board movement has no fixed head site.

### Fixed (2026-12-25 — Sensor sessions and 3D markers)

- A browser sensor waits for a measurement before its marker lights up.
  Each stream returns to idle after 4.5 seconds without a reading.
  Reconnecting a device discards replies from its previous session.
- The 3D view distinguishes live and simulated signals by shape, colour
  and text. The selected reference has room for its name on small screens.

### Fixed (2026-12-25 — EEG source labels)

- The device list and body map now identify simulated EEG and BrainFlow
  playback. When several devices are connected, a sample contributes
  channels and its simulation label only to its own connection.
- The device list counts EEG rows containing at least one finite reading.
  A zero reading counts, and an empty row does not.

### Changed (2026-12-24 — 3D anatomy)

- Wide views of the 3D anatomy use smaller graphics buffers. The viewer
  skips empty columns on both sides and keeps the original sampling
  density for the body and the full width for sensor labels.

### Fixed (2026-12-24 — Atlas cross sections)

- Shade only closed outlines of the selected structure in the Human
  Holonomic Atlas. Open contours remain visible without an artificial
  fill across their endpoints, including in saved sections.

### Fixed (2026-12-24 — Bluetooth heart rate measurements)

- Reject a heart rate notification with missing or incomplete RR intervals
  when its flags declare intervals. Report the error in the sensor panel
  and continue with the next notification.

### Added (2026-12-24 — Sensory device routes)

- Added surface EMG to the body map and calibration profiles. The device guide covers Muse 2016, Callibri Yellow, FreeEEG32, FreeEEG128, IronBCI32 and Enophone. Physical verification is pending.

### Added (2026-12-24 — BrainBit EEG)

- Show BrainBit connections on the scalp map. Use the fixed channel layout
  and request a serial port only for the legacy BLED112 dongle.

### Changed (2026-12-24 — Wearable imports)

- Devices shows saved imports from Oura, WHOOP and Withings when the server offers them.
  These imports and Fitbit records from Google Health stay out of the live connection list
  and never light up the body map as active streams.

### Security (2026-12-24 — development tools)

- The tools that check the code and build the guide site use linkify-it
  5.0.4 and minimatch 11.0.27. These releases repair
  published vulnerabilities. The delivered application does not contain them.

### Fixed (2026-12-24 — EmotiBit on the wrist map)

- The device manager explains why live EmotiBit connections are disabled.
  The wrist map excludes EmotiBit playback from live readings. The backend
  can still replay audited channels from existing files after a version check.

### Fixed (2026-12-24 — Fitbit device plans)

- The sensory map now lists Google Health as the planned path for Fitbit.
  [Google closed the Fitbit Web API and Fitbit OAuth on 2026-11-02](https://developers.google.com/health/about).

### Fixed (2026-12-24 — Fitbit sync through Google Health)

- The device catalogue and wrist map distinguish saved Fitbit readings from live streams.
  Google Health imports require fresh Google OAuth consent. Fitbit cannot drive live feedback.

### Added (2026-12-24 — Planned gForce mapping)

- The surface EMG site lists gForcePro and gForceDual as planned. Neither board supports live acquisition or playback here.

### Fixed (2026-12-24 — Hardware evidence)

- Sensory now states that no physical device has been verified yet.

### Fixed (2026-12-24 — Local device inputs)

- Shimmer3 GSR+ connections now require the paired Bluetooth serial port.
  Switching devices clears the port.
- You can select an EEG outlet by name when connecting a Lab Streaming
  Layer stream. The scalp marker lights up for EEG samples from that
  connection and stays idle while the inlet has no EEG data.

### Added (2026-12-24 — Muse BLED112 connections)

- Muse S and Muse 2 users with a BLED112 dongle can enter its serial port.
  Both models still require bench qualification before live use.
- The head map now checks Muse EEG, movement and optical data separately.
  A local connection alone cannot light up a site, and local EEG does not imply
  a live optical signal.

### Security (2026-12-24 — Next.js 16.5.3)

- The application builds with Next.js 16.5.3. Release 16.5.2 closed eight
  vulnerabilities. Seven need a running Next.js server, an unusual build
  folder or fonts fetched through Turbopack, and this static application uses
  none of them. The eighth needs a link built from untrusted input. Every link
  here leads to a page of the application, and the content security policy
  admits no script from another origin.

### Fixed (2026-12-24 — Individual atlas tools saved from the application)

- Save the six comparison and review tools as standalone files. They
  open with their bundled examples, without asking for the application's
  startup script. Menu links open the other tools online.

### Fixed (2026-12-24 — OpenBCI inputs)

- Cyton, Cyton+Daisy and Ganglion use the local dongle serial port.
  Ganglion also accepts an optional Bluetooth address.
- Assign shared inputs to ECG, EMG or EOG. The sensory map follows
  channels present in the latest frame from that board. EOG shows
  electrical measurements around the eyes. Optical gaze tracking
  and pupil measurements remain planned.

### Added (2026-12-24 — Planned PiEEG scalp mapping)

- PiEEG appears on the scalp as a planned EEG board. Live acquisition is unavailable.

### Changed (2026-12-24 — Whole-body projection between two sections)

- Draw the shaded whole-body projection of the Human Holonomic Atlas
  with even edges between two neighbouring sections instead of steps. The
  page says that these intermediate shapes are not measured. Parts that
  split or lie apart keep the shape of their own section.

### Changed (2026-12-24 — Rotation of the whole-body projection)

- Reuse the drawing buffers when rotating the shaded body in the
  Human Holonomic Atlas. Each section now finds its visible intervals
  once per view, including when two neighbouring sections share them.

### Security (2026-12-24 — Python 3.14.11)

- The checks and the development container use CPython 3.14.11. Its release of
  8 December 2026 closes vulnerabilities, among them in `socket.getaddrinfo()`,
  the TLS support of `asyncio` and `http.cookies`.

### Fixed (2026-12-24 — Saved body sections)

- Offer the offline file in the application once both references load.
  When the saved page opens on its own, links to other atlas tools and
  the 3D body now lead back to the application. The full offline archive
  keeps its local navigation.

### Fixed (2026-12-24 — Sensory volume animation)

- Stop redrawing the 3D overlay when the section hides every moving
  source. Keep active feedback paths running and resume the animation
  when a source comes into view.

### Changed (2026-12-24 — 3D density generation)

- Reduce temporary storage for smoothing the 3D skin from three volume
  allocations to one 72 KiB plane. Keep all four texture channels intact.

### Fixed (2026-12-24 — 3D rotation)

- Rotate the Sensory model through the final pointer position, including
  quick drags where only the release carries the movement.

### Fixed (2026-12-24 — Sensory feedback motion)

- Move each 3D feedback signal at a steadier speed along its curve.
  Keep the same path, direction and travel time when the view changes.

### Fixed (2026-12-24 — Mobile feedback captions)

- Label visible 3D feedback connections on narrow screens where space
  permits. Wrap device names and keep sensor markers available for selection.

### Fixed (2026-12-24 — Sensory anatomy contours)

- Smooth the edges of still 3D anatomy on supported graphics devices.
  Keep the lighter rendering path while the camera moves.

### Fixed (2026-12-24 — 3D motion under load)

- Keep the first frame of a rotation or depth change lightweight even if
  rendering was delayed. Restore full detail once the motion stops.

### Fixed (2026-12-24 — 3D keyboard recovery)

- Return keyboard focus to the 3D volume button when graphics context loss
  closes the focused viewer. Leave focus alone if the reader has moved on.

### Fixed (2026-12-24 — 3D skin visibility)

- Keep hidden sensor markers and their labels marked behind the skin while
  rotating the 3D reference or adjusting a section.

### Fixed (2026-12-24 — Device status)

- Sensory distinguishes available adapters from hardware that has passed verification.

### Fixed (2026-12-24 — Shimmer3 GSR+)

- The wrist marker now lights up when the connected Shimmer3 GSR+
  supplies skin conductance samples. A connection alone, a frame
  from another device or an EmotiBit recording leaves it idle.
- The body map reports the sample count from the server and labels
  simulated device frames separately from live measurements.

### Changed (2026-12-23 — whole-body sections drawn as outlines)

- The sections come from the two original HuBMAP models, every 10 mm instead
  of every 15 mm, as outlines in whole millimetres instead of 4.5 mm cells.
  A link to a section height made before this change opens the nearest new
  section.
- The page loads the sections as a file of its own, `body-sections.js`, and
  is a third of its former size. "Save sections offline" writes one page
  that carries the sections and opens without the application.

### Changed (2026-12-23 — size budgets of the web application)

- `config/web-baseline.json` raises `javascriptBytes` by 256 KiB, from
  2,523,136 B to 2,785,280 B, and `totalBytes` by 192 KiB, from
  5,242,880 B to 5,439,488 B (owner decision 2026-12-23). The outlines of
  the whole-body sections are a script file of their own. The limits for
  CSS, for the largest script and for one page stay.

### Added (2026-12-23 — 21 more structures in the Human Holonomic Atlas)

- The whole-body sections show 39 structures instead of 18. New are the
  larynx, the mouth, the salivary glands, the tonsils, the thymus, the
  liver, the gallbladder, the bile and pancreatic ducts, the pancreas, the
  spleen, the small and the large intestine, the ureters, the urethra
  (male), the vagina, the breasts and the sternum (female), the vessels of
  the abdomen and pelvis, the leg bones, a thigh muscle and samples of
  abdominal fat. The page names the organs that the source does not hold.
- The card of an organ without a measurement of its own links to the nearest
  tissue that was measured, and names the species.

## [0.4.1] — 2026-12-23

An atlas and accessibility release. The Human Holonomic Atlas starts with the two reference bodies, and
each of its structures opens on the 3D body of the Devices page and leads back to its card. Screen readers
announce the error messages of 22 more views. An address with a final slash leads to its page.

### Before you upgrade

- Release version 0.4.2 of the backend first. The tests of this release run against it.
- Install the web server file `operations/caddy/fluctara.caddy` together with this release. It holds the
  rule for addresses with a final slash.

### Fixed (2026-12-23 — Links between the atlas and the application)

- Each structure card of the atlas leads to the same structure on the
  3D body of the Devices page.
- The link from the atlas overview back to the application works again;
  it led to a missing page.
- The atlas says when the chosen body lacks the linked structure.

### Changed (2026-12-23 — atlas research tools)

- The menu of the Human Holonomic Atlas names the four tools that open a report of the reader as a group, "Research tools".
- Each of these tools opens with a synthetic example. Three examples are new and come out of the published exporters, run on invented shapes and landmarks. "Clear and restore example" removes an opened report.
- The CT surface review can be saved for use without a network, like the other viewers.

### Fixed (2026-12-23 — links to a body section)

- A link to a body section or to a structure in the Human Holonomic Atlas moves the page to the
  picture of that section when it lies outside the screen, as on a phone. The note about the
  origin of a linked section stands beside the picture.

### Added (2026-12-23 — atlas structures)

- The Human Holonomic Atlas starts with the female and the male reference body. A click on an organ, or on one of 18 names, opens its card.
- The card states where the structure lies and how large it is, which measured values the atlas holds, their source, licence and uncertainty, and where nothing is known.
- The page with the whole-body sections holds the same contours in fewer bytes.

### Fixed (2026-12-23 — expiry of a claim)

- Correcting or reviewing a claim keeps its expiry. The form mixed UTC with the reader's local time and moved an untouched expiry by the difference.

### Changed (2026-12-23 — claim review tests)

- The claims page now tests evidence submission, corrections, revocations and
  human review against a local server. The session, plans and closed-loop
  pages request disclosures from the same application used in production.

### Changed (2026-12-23 — sky calculations)

- The web tests now request sky positions, natal charts, transits and lunar
  phases from a local server. They check the observation times and longitudes
  against the records returned with the positions.

### Changed (2026-12-23 — audio and delivery checks)

- Test manual stops at different sample rates and block sizes, and check that interrupted
  downloads preserve the original data when reassembled.
- Check that each privacy notice keeps its own version and membership decisions match the current tier.

### Fixed (2026-12-23 — evidence map comparisons)

- Switching graphs during a comparison or export no longer leaves the Compare revisions button disabled on the new graph.

### Fixed (2026-12-23 — Addresses with a final slash)

- An address such as `/devices/` or `/login/` now leads to its page.
  Before, only the address without the final slash worked, and links
  with the slash ended on the page for missing addresses.

### Changed (2026-12-23 — Learn library tests)

- The Learn tests now search the running server's catalogue, follow a learning
  path and check that selecting Planets hides entries from other topics.

### Fixed (2026-12-23 — Sensory feedback curves)

- Separate the paths from the scalp and ear to the controller on wide
  screens. When a depth cut leaves one sensor on the body and two in
  the top row, route the outer connections around the middle one.

### Fixed (2026-12-23 — Sensory feedback paths)

- Keep feedback paths in screen order when the depth cut places several
  sensors in one row. Selecting a different sensor keeps its connection
  on the same controller port. Leave space under dimmed markers so
  a line underneath cannot light up an unrelated sensor.

### Fixed (2026-12-23 — Sensory reference lighting)

- Light the edges of translucent reference skin so fingers and limbs
  stand out against the grid. Preserve the opacity setting and the
  lighting of the internal structures.

### Fixed (2026-12-23 — Sensory display density)

- The 3D annotations in Devices now redraw when the window
  moves between displays with different pixel densities.

### Fixed (2026-12-23 — Sensory touch controls)

- Keep the original drag active when another finger lifts from the 3D
  view. Stop rotation or probe movement when the original contact is
  cancelled.

### Fixed (2026-12-23 — Sensory 3D selection)

- Mark the selected sensor with an inner ring during feedback paths.
  Select an endpoint outside the cut by tapping its label or marker.

### Fixed (2026-12-23 — Isolated structures)

- When a link frames a single structure, unrelated sensor markers and
  feedback paths stay out of the view. Choose a body region to see them
  again with the same sensor selected.

### Fixed (2026-12-23 — Keyboard focus after an atlas link)

- After following a structure link and switching to the 2D atlas,
  reopen the 3D volume with Enter to focus the model again.
- Align the return link with the anatomical layer controls.

### Fixed (2026-12-23 — Sensory volume detail)

- Keep more detail while rotating the 3D body on wide displays by
  leaving transparent side margins out of the volume render. Keep the
  sensor overlay and reference anatomy at full width.

### Fixed (2026-12-23 — Sensory 3D captions)

- Wrap long sensor names in the 3D cut view so the letters stay readable
  on narrow screens. Keep the route markers in their original positions.

### Fixed (2026-12-23 — Returning to an anatomical detail)

- Choose the linked organ again after viewing the whole body to see
  just that organ. Adding another layer by hand adjusts the view to
  show both structures.

### Added (2026-12-23 — Sensory structure links)

- Open one structure from a female or male reference in the 3D view.
  The camera fits the structure to the screen. Follow the link beside
  the layer controls to see its Human Holonomic Atlas card.
- If the reference lacks the requested structure, the current view stays
  in place. A change of view cancels a pending request.

### Fixed (2026-12-23 — Sensory wrist views)

- Keep the fingertips in view when rotating either wrist at default zoom
  on the female, male and BodyParts3D reference models.

### Fixed (2026-12-23 — Structure links through sign-in)

- Open a Devices structure link while signed out and return to the
  requested structure after signing in on the same page.

### Changed (2026-12-23 — Studio downloads)

- Check that Studio reads the original poster and video after a download in several parts
  and refuses the archive if any part is missing.

### Changed (2026-12-23 — test configuration)

- Playwright and Vitest suites now live in `config/test/`. The default
  commands and package scripts still work from the repository root. When
  passing a named configuration directly, include the new directory in its
  path, for example `--config config/test/playwright.nightly.config.ts`.

### Fixed (2026-12-23 — theta–gamma measurements)

- A late error from an earlier mode request no longer appears over a new measurement after the account refreshes.

### Fixed (2026-12-22 — error messages for screen readers)

- Screen readers now announce the error messages of 22 more views, among them sign-in, security, privacy and
  devices. They appeared on the page without a word to anyone who cannot see it (WCAG 4.1.3). A lint rule keeps it so.
- Confirmations in eight views, such as a saved mail choice or a finished password reset, are announced as well.

### Changed (2026-12-22 — Human Holonomic Atlas)

- Every page of the atlas has the same menu, which marks the open page. The surface review had no link back.
- The first page introduces each page in one sentence and separates the reference data from the tools that need a report of your own.
- Links and pages carry the same names. Text no longer touches the controls below it.

### Fixed (2026-12-22 — theta–gamma coupling control)

- The coupling control measures its new value also when it is moved by the keyboard or by assistive technology.
  Only a mouse or a touch started the measurement; the page showed the result of the former setting.
- A late answer to an earlier setting no longer replaces the result of the present one.

### Fixed (2026-12-22 — resuming an account deletion)

- When the time to resume an interrupted account deletion has ended, the page now says so and offers the way
  to sign-in. It showed "Not authenticated" and kept offering a retry that could not succeed.

### Fixed (2026-12-22 — eye tracker records)

- An eye tracker record with a pupil diameter too large to convert to millimetres is refused. It gave an infinite diameter.

### Changed (2026-12-20 — Sensory rendering)

- Soften the illustrative body's silhouette and improve the separation
  of anatomical layers with directional lighting. Refine stationary
  views while keeping the interactive pixel limits during rotation.

## [0.4.0] — 2026-12-22

A sensory atlas, privacy and audio release. The body map opens in three dimensions and compares devices,
reference sections and local scans. The study builder offers a double-blind comparison of a beat with a
matched sham. Tactile output follows a profile of the transducer and a limit on the vibration dose. Tonal
playback keeps its phase when the browser skips frames.

### Before you upgrade

- This release needs version 0.4.0 of the backend. Release the backend first.
- A person who has not given the biometric choice sees a notice with a link to Privacy where the backend
  now asks for that choice: personal study records, EVS, calibration, sleep, mood and tracker entries.
- A choice made under an earlier notice must be made again.
- A sensor that sends only a breath signal no longer keeps a closed-loop session running.

### Fixed (2026-12-22 — Test order with a real backend)

- Unit tests that share one real backend run in their written order, because later
  tests use the records that earlier ones create. All other tests stay in random
  order.

### Fixed (2026-12-22 — Bed gain rounding)

- The gain of a sound bed is rounded down to a value that the audio engine can store. Rounding to
  the nearest value could raise a bed at the limit above the peak ceiling by one rounding step.

### Added (2026-12-22 — Benchmark uncertainty)

- Every benchmark reports the mean of its repeated timings with its uncertainty at 95 % coverage.

### Changed (2026-12-22 — Breath-only serial sensors)

- A serial sensor that sends only a breath signal gives the supervisor no safety input, so the
  session stops after the three-second signal hold. A frame that grades its own signal quality keeps
  the session running.

### Fixed (2026-12-22 — Sensor channels by quantity and unit)

- The local closed loop no longer treats every sensor channel as EEG. A heart rate, an oxygen value
  or a battery level used to reach the EEG control slot. Each channel now goes to a slot only when
  its measure and its declared unit fit that slot.
- The safety supervisor no longer reads other signals as an EEG peak. A beat interval of 900 ms
  counted as 900 µV, so the 0.1 Hz RSA demonstration stopped by itself after three seconds. Serial
  heart data now gives the supervisor a heart rate and an RMSSD.
- EEG that a serial sensor declares in volts, millivolts or nanovolts is converted to microvolts, and
  beat intervals in seconds to milliseconds. An EEG of 0.5 mV used to count as 0.5 µV and could not
  stop a session.
- A serial line must name its unit for every measure except EEG and heart rate, and a unit that does
  not fit the measure is refused before the frame is sent on. A full serial frame with missing,
  miscounted or non-finite samples is refused too.

### Fixed (2026-12-22 — Console warnings in tests)

- The vagal rhythms page gave its allowance and its player the same React key,
  so React could duplicate or drop one of them.
- An emptied number field of the tinnitus and protocol sound forms is empty
  instead of holding an invalid number.
- The studio editor keeps an optional generator setting editable when a saved
  project does not contain it.
- A console warning now fails the unit test that causes it, including the
  message about updates outside act(). The tests that caused that message
  now wait for the page to settle.

### Added (2026-12-22 — coverage badge)

- The README shows the coverage of the main unit suite that CI publishes on Codecov.

### Fixed (2026-12-22 — Dependency canary selection)

- The weekly dependency canary runs only the unit tests that need no backend.
  Vitest ignored the exclusions it was given, so the canary failed on tests that
  could not start one.

### Added (2026-12-22 — Guide index, public coverage and FAIR record)

- The built documentation site holds an `llms.txt` with the title, the first
  sentence and the page of every guide, and the link check refuses a site
  whose index does not match its guides.
- CI publishes the line coverage of the main unit suite on Codecov after its
  own thresholds pass.
- `docs/fair4rs.md` compares the repository with the FAIR principles for
  research software and names the gaps.

### Fixed (2026-12-22 — Licence of JSON files)

- Every JSON file added since 2026-10-01 has its licence and copyright in a
  file beside it, because JSON has no comments.

### Fixed (2026-12-22 — Missing sensor samples)

- A serial sensor line with a missing sample is refused. The app read `null`, an empty text and
  `true` as the numbers 0, 0 and 1.
- A device name that is not valid UTF-8 is refused with a clear message.

### Added (2026-12-22 — DOI of the archived releases)

- The README and the citation file name the DOI under which Zenodo archives the releases since 0.3.2.

### Security (2026-12-22 — Semgrep scan of the sources)

- CI scans the TypeScript, JavaScript and Python sources with the public Semgrep rule packs.
  A finding fails the run unless `config/semgrep-reviewed.json` lists it with the reason why
  it is safe.

### Added (2026-12-22 — supply-chain scorecard)

- OpenSSF Scorecard rates the default branch after every push and weekly, and publishes the result.

### Fixed (2026-12-22 — credits for adapted data)

- `NOTICE.md` names the source, holder, licence and files of all adapted anatomy and study
  data. `REUSE.toml` now states the CC BY and CC BY-SA parts of the atlas pages, which it had
  listed as AGPL only.
- Five unused icons of the framework's project template are gone from `public/`. They had been
  recorded as Fluctara's own work.

### Changed (2026-12-21 — Import layers)

- ESLint now enforces the import layers: route modules may use components
  and the library, components may use the library, and the library uses
  neither at run time. The room sharing scopes moved into the library, which
  had imported them from a component.

### Changed (2026-12-21 — Random test order)

- Unit tests now run in random order inside every file. A failure prints the
  seed that repeats it with `vitest run --sequence.seed=<seed>`. Three test
  files that relied on an earlier test's state now start from their own.

### Changed (2026-12-21 — browser engine rebuilt after lint attributes)

- Rebuilt the browser WebAssembly module after Rust lint attributes moved
  source lines that its panic locations name. Behaviour, size, bindings and
  the audio worklet module are unchanged.

### Added (2026-12-21 — Weekly quality checks)

- Generated-input tests hold the browser safety dose, the haptic scale, the
  flight-record hash and the acoustic dose to their rules. A state machine
  checks that the dose meter does not depend on how audio is split.
- A weekly workflow mutates the safety, session and consent modules, reports
  unused code and undeclared dependencies for review, and tries the newest
  dependency versions within their declared majors.
- The session tests now cover lineage comparison, failed token rotation and
  every route that changes the sign-in cookie.

### Added (2026-12-20 — Account changes in the sensory map)

- Test that signing in from a second tab closes the first account’s 3D scene
  and clears the device inspection and pending synthetic rate.

### Fixed (2026-12-20 — Ambient playback clock)

- Ambient playback continues from the next unplayed sample if the browser
  reports a repeated or earlier audio frame. Progress continues to the end
  of the track even if the reported clock stalls.

### Added (2026-12-20 — Anatomy delivery)

- Account for anatomy downloads from JavaScript in the API inventory.
- Check server pack availability and local scan isolation across account changes.

### Added (2026-12-20 — coverage checks)

- Run `node scripts/coverage-ratchet.mjs` on a clean checkout of the latest
  successful main push with authenticated GitHub CLI access. Review the
  resulting diff before applying it. Existing coverage floors never decrease.

### Fixed (2026-12-20 — Whole-body projection orientation)

- Align whole-body rotation with the Sensory camera. Choose the front, right,
  back or left view without rotating the transverse section. Anatomical
  side labels stay fixed on the section in the web and offline viewers.
- Repeat the live scale bar length as readable text below the section.

### Changed (2026-12-20 — Human Holonomic Atlas)

- Link the research tools from the atlas overview and share their visual
  theme offline. Choose a forearm section in the anatomical overview and
  switch between depth shading and the original whole-body contours.

### Fixed (2026-12-20 — Microphone recovery)

- A damaged microphone sample no longer prevents later breathing estimates.
  The app discards the affected interval and waits for fresh input before
  reporting a valid estimate again.

### Fixed (2026-12-20 — browser export size)

- Shared medium-sized modules across browser routes and limited utility CSS
  generation to production JSX and TSX views. The atlas fits the existing
  JavaScript and stylesheet budgets without changing the audio worklets.

### Added (2026-12-20 — Reference calibration interoperability)

- Verify that the body map imports and re-exports all 19 sensor positions
  on each of three reference surfaces without changing their coordinates.

### Fixed (2026-12-20 — Catalogue camera focus)

- Apply the selected catalogue location when the map opens, without waiting
  for a timer. Later device updates preserve manual camera adjustments.

### Changed (2026-12-20 — Landmark comparison view)

- Show the reason for each rejected scan pair, the number of held-out
  matches used and signed changes on a shared scale. Explore a labelled
  synthetic example without loading a report. Keep each pair together
  on narrow screens and distinguish small changes from ties.

### Added (2026-12-20 — function complexity checks)

- CI and local preflight now check cyclomatic complexity in application code,
  browser worklets and build scripts. New functions may score at most 10.
  Existing functions above 10 may only keep or reduce their score.
- Run `pnpm complexity` to check the limits. After simplifying a function,
  run `pnpm complexity --update` and include the reduced limits in the change.

### Changed (2026-12-20 — Vitest coverage thresholds)

- The main test suite now requires 95.69 % statement coverage, 93.93 % branch coverage,
  95.51 % function coverage and 96.85 % line coverage. These thresholds use the
  exact counts from run 50564051487 at `3f69edf`, rounded down to two decimal places.

### Added (2026-12-20 — Declared landmark cohorts)

- Show scan modalities and the declared fit protocol in the Atlas cohort viewer. Keep older reports readable and flag missing participant grouping.

### Added (2026-12-20 — Device site mapping)

- Explore 46 catalogue associations in the 2D and 3D body map. Switch between
  sites, identify related feedback loops and return to the same catalogue card
  without selecting a device for connection or changing a live stream.

### Fixed (2026-12-20 — account email change links)

- The release checks now require the email change confirmation page in the
  local export and the staged release. Public verification also checks the
  link after activation and restores the previous release if the check fails.

### Added (2026-12-20 — Expanded sensory anatomy)

- Expand the live 3D view to the viewport. Keep the selected sensor, camera,
  anatomy, depth probe and cut when returning to the map.

### Changed (2026-12-20 — Expanded sensory feedback)

- Follow sensor inputs, the controller and outputs inside expanded 3D anatomy.
  Selecting a phase pauses the illustration and keeps the inline view in sync.
  A closed decision gate disables stepping and identifies the blocked output.

### Fixed (2026-12-20 — Devices anatomy viewport)

- Show the whole 3D canvas when opening the Sensory volume on phones and
  desktops. Open with the keyboard to rotate immediately with the arrow keys.
  A delayed load respects navigation to another section.

### Added (2026-12-20 — Catalogue inspection)

- Document account scoping, device and site selection, and focus return
  for catalogue navigation in the sensory body map.
- Describe the geometry, layer controls and camera state of the 3D viewer.

### Changed (2026-12-20 — JavaScript budget for the audio worklet fixes)

- `config/web-baseline.json` raises the `javascriptBytes` budget by 64 KiB, from 2,457,600 B to
  2,523,136 B (owner decision 2026-12-20). `totalBytes`, the CSS, the largest-asset and the HTML
  ceilings are unchanged.
- The eight real-time audio fixes of 2026-12-20 (output delay and route refusal, sensor rate
  validation, ambient clock, tonal ramps and phase bounds, loopback gap check, breath recovery)
  add 1,391 B to the export: 2,456,391 B before them and 2,457,782 B after them, measured on local
  builds. That was 182 B over the old budget, which had 1,209 B of headroom.
- The raise is larger than this batch needs because the application and the landing page are
  still growing; it leaves about 64 KB of headroom after the fixes.

### Fixed (2026-12-20 — Sensory reference navigation)

- Follow updated Sensory links and browser history in the open atlas.
  Show the vertical offset from the original site on the same reference.
  Switching specimens suppresses the comparison until the reference matches.

### Changed (2026-12-20 — Feedback path layout)

- Keep the controller on the same side of the anatomy as the camera turns.
  Separate nearby signal paths and label visible endpoints on wider screens.

### Fixed (2026-12-20 — Loopback timing)

- Loopback calibration now distinguishes a change in audio block size
  from a gap or overlap in the recording.

### Fixed (2026-12-20 — mail preference editing)

- Wait for account loading to finish before fetching mail preferences.
  Refreshing the same profile preserves unsaved choices. Switching accounts
  clears the draft and locks the form until the new choices arrive.

### Added (2026-12-20 — Application API methods)

- Resolve the methods used by Studio, audio and geometry clients. Index
  TypeScript references once per extraction and distinguish session
  comparisons from actual sends.

### Changed (2026-12-20 — Nerve detail in the anatomy viewer)

- Refine fine branches in nerve and eye views after movement stops.
  The viewer keeps the same source meshes, sensor positions and depth
  controls. Hardware without compatible multisampling uses the existing
  single-sample renderer.

### Changed (2026-12-20 — Output route coverage)

- The main test suite now requires 95.71 % statement coverage, 93.95 % branch coverage,
  95.52 % function coverage and 96.86 % line coverage. These thresholds use the
  exact counts from run 50593146330 at `d7e31e1`, rounded down to two decimal places.

### Changed (2026-12-20 — Compact reference sections)

- Reduce the size of the whole-body viewer by 888 bytes while retaining
  every section and contour in both reference models.

### Fixed (2026-12-20 — Study playback receipts)

- Moving the audio slider in a blinded study no longer counts the skipped
  interval as playback or unlocks confirmation before playback begins.

### Fixed (2026-12-20 — route measurements)

- Discard numeric loopback measurements when the output changes or disappears.
  A new device needs its own calibration. Invalid sensor delays now block
  Tier-1 admission even when the audio output has a valid calibration.

### Fixed (2026-12-20 — audio route latency)

- A manual latency override can no longer shorten a measured output delay and
  admit a route over the Tier-1 limit at startup or after a route change.

### Fixed (2026-12-20 — Output route refusal)

- Closed-loop audio now refuses invalid output delays at startup and when
  switching devices. A rejected update can no longer reuse the previous
  device’s measured latency.

### Fixed (2026-12-20 — changing audio outputs)

- Switching outputs clears the previous device’s transport and numeric delay.
  Tier-1 playback waits for fresh evidence, even if an earlier device request
  completes late. The session shows the current route refusal while telemetry catches up.
  Changes during audio startup invalidate the old measurement before playback.
  A default selection cannot qualify a different device still reported by the browser.

### Fixed (2026-12-20 — Bilateral scan orientation)

- Reject reversed or indistinguishable lung and kidney surface centres in
  registered scans and predicted phases. Preserve the current model and
  its layer selection when an import fails. A single organ remains usable
  without inventing the opposite side.

### Added (2026-12-20 — Sensory reference sections)

- Open the closest sampled section of the same female or male reference
  in a separate Atlas tab. Show the distance to the selected plane and
  keep local scans and personal adjustments out of the link.

### Changed (2026-12-20 — Whole-body sections)

- Show which sampled sections contain the selected structure and navigate
  directly between them. Keep the full section slider, improve mobile
  projection layout and limit contour selection to the visible area.

### Changed (2026-12-20 — security metadata)

- Recorded Bandit and the public CodeQL and dependency review checks in the
  Security Insights inventory.

### Fixed (2026-12-20 — Sensor packet rates)

- Closed-loop audio now rejects sensor packets with a missing, zero or
  invalid sampling rate on both transports. The message port previously
  treated some of these packets as 250 Hz data.

### Fixed (2026-12-20 — Local calibration)

- Keep the latest placement, reset or file choice when calibration reads
  overlap. Reject unexpected profile fields without replacing existing sites.

### Added (2026-12-20 — Sensory catalogue contract)

- Check the public sensory directory against the real device API, map
  controls and feedback routes during browser integration tests.

### Changed (2026-12-20 — Sensory utility sources)

- Build the anatomy control styles directly from the two viewer modules.
  Skip unused styles triggered by source text and identifiers.

### Added (2026-12-20 — Reference site height)

- Keep the original Sensory height visible on the body and section strip
  while browsing other planes. Hide the markers on a different reference.

### Fixed (2026-12-20 — sleep journal requests)

- Keep smaller modules with their browser routes so the sleep journal loads
  within the existing request limit while larger shared modules stay deduplicated.

### Added (2026-12-20 — Expanded camera controls)

- Switch anatomical viewpoints, read yaw and tilt and adjust atlas zoom
  in the expanded view. Keep the same camera and magnification on return.

### Added (2026-12-20 — Local Atlas imports)

- Reject ambiguous JSON keys and malformed UTF-8 in local reports and
  sensor calibration files. Preserve existing placements on refusal.
- Show extreme cohort errors with a warning when a fit moves a point
  beyond the original coordinate range.

### Fixed (2026-12-20 — Experiment Studio)

- Keep an open study and its playback session when the same account's
  profile refreshes. Clear the workspace immediately on account change.

### Fixed (2026-12-20 — worklet monitoring)

- Closed-loop monitoring clears unreadable measurements and recovers when a
  valid report arrives. Sleep gate refusals now display a pause notice.

### Fixed (2026-12-20 — Tonal playback through frame gaps)

- Tonal playback now finishes a mute or pitch change on schedule when the
  browser skips audio frames. Both channels resume at the expected phase.

### Fixed (2026-12-20 — Tonal start phase)

- Tonal playback rejects invalid starting phases before they can produce
  nonfinite audio samples. A scheduled source keeps the phase values it
  validated even when the caller later edits the original settings.

### Changed (2026-12-20 — browser engine rebuild)

- Rebuilt the browser and audio worklet WebAssembly modules from the reorganised
  Rust sources. The JavaScript bindings, TypeScript declarations and exported
  interface remain unchanged. The audio worklet binary remains 118,523 bytes.

### Changed (2026-12-20 — deterministic browser sampling)

- Rebuilt the browser and audio worklet WebAssembly modules with the shared
  random number generator. The JavaScript bindings, TypeScript declarations
  and exported interfaces are unchanged. The worklet now uses 118,926 bytes.

### Fixed (2026-12-20 — worklet documentation audit)

- The documentation audit now measures each original worklet once, even after a local
  development build creates content-hashed copies. New source files still start with a
  zero allowance for undocumented exports.

### Changed (2026-12-20 — closed-loop worklet)

- Separated sensor packets, telemetry, route checks and module loading from audio session management.
  The public worklet imports, shared buffer layouts and route refusal order are unchanged.

### Added (2026-12-19 — lint every tracked Dockerfile)

- CI and local preflight run Hadolint 2.16.1 on all tracked Dockerfiles, including the development container.
  Run `pnpm lint:dockerfiles` to reproduce the check locally.

### Added (2026-12-19 — strict Python checks for frontend tooling)

- CI and preflight check all tracked Python files against the backend used to render audio fixtures.
  The noise generator now uses the backend's five allowed noise colours at both sample rates.

### Added (2026-12-19 — interactive sensory atlas)

- Trace feedback paths on a rotatable body map. The view marks blocked paths
  and distinguishes illustrative pulse timing from estimates based on recent
  R–R intervals. The two-dimensional diagram remains available without WebGL.

### Changed (2026-12-18 — the app ships the closed-loop engine rebuilt from its reorganised sources)

- The app's `fluctara_wasm_bg.wasm` and `fluctara_worklet_wasm_bg.wasm` are the engines rebuilt from the server's reorganised closed-loop sources, and `config/wasm-provenance.json` records them. They render the same audio bit for bit; the worklet engine stays under its 120,000-byte budget at 118,523 bytes.

### Fixed (2026-12-18 — mail preferences stay locked when they cannot load)

- When your saved mail choices cannot be loaded, the mail preferences page now keeps every switch locked and offers a retry, instead of showing default choices that a save would have written over your real ones. The message no longer repeats the raw technical error.

### Fixed (2026-12-18 — mail preferences keep your changes)

- The mail preferences page now waits until your saved choices have loaded before you can change them, so a slow load can no longer undo a box you had just ticked.

### Changed (2026-12-18 — the Vitest coverage floors rise to the last green measurement)

- The main Vitest coverage thresholds rise from 95.53/93.58/95.39/96.73 to 95.66/93.82/95.48/96.82 (statements/branches/functions/lines). These are the totals the green CI run 50255191940 measured at eecef29, floored to two decimals.

### Added (2026-12-17 — Bandit for the frontend's Python tooling)

- `pnpm lint:python-security` runs Bandit 1.9.4 over every tracked Python file. Today these are the changelog renderer and the ambient fixture builder.
  - It runs at medium severity, the level the backend gate uses.
  - It runs in preflight and in the static-analysis job.
- Bandit comes from a new hash-locked set, `requirements-ci-bandit.txt`.
  - Its shared dependencies are constrained to the versions of the audit and lint sets.
  - `pnpm audit:python` audits it in a second pip-audit call, because pip-audit refuses a package listed in two files of one call.
  - The development container installs it too.
- Both files pass. The two Low findings in the renderer are its list-form subprocess call to Scriv.

### Added (2026-12-17 — the development container is built and checked in CI)

- A new CI job, `development-container`, uses the container the way an editor does:
  - it builds the image from `.devcontainer` with its pinned base images;
  - it runs the post-create command as the container's `node` user over the checkout;
  - it then runs `.devcontainer/check-environment.sh`, which CONTRIBUTING now names. The script prints the Node.js, pnpm and Python versions, checks the changelog preview and type-checks the app.
- `pnpm lint:shell` now takes every tracked shell script from git, so the `.devcontainer` scripts are checked too.
- A test keeps the job, `devcontainer.json`, the Dockerfile and CONTRIBUTING in step.

### Changed (2026-12-17 — JavaScript budget for the tactile transducer unit)

- `config/web-baseline.json` raises the `javascriptBytes` budget by 32 KiB, from 2,424,832 B to
  2,457,600 B (owner decision 2026-12-17). `totalBytes`, the CSS, the largest-asset and the HTML
  ceilings are unchanged.
- The tactile transducer unit added 16,166 B to the export: 2,420,605 B before it, 2,436,771 B
  after it, measured on local builds. That covers the 17-profile transducer catalogue with its
  citations, the Shokz air+bone routing, the controllers' dose-limiter wiring, and the 2,974 B
  dose worklet. The budget had 4,227 B of headroom before the unit and has about 21 KB after it.
- `config/wasm-provenance.json` matches the backend record again. The backend refreshed only the
  input fingerprint; the shipped bytes are unchanged.

### Security (2026-12-17 — the accepted minimatch advisories reviewed again)

- GHSA-g3hv-75wg-m249 and GHSA-c859-jr93-m5j4 were reviewed again on their due date. typedoc
  0.28.20 is still the latest release and still requires `minimatch ^10.2.5`; its 1.0.0 dev
  builds are older and require `^3.0.0`. Both advisories are still active and fixed only in
  minimatch 11. The path stays documentation tooling, absent from the production dependency
  tree. The next review is due 2026-12-31 in `osv-scanner.toml` and `pnpm-workspace.yaml`.

### Added (2026-12-17 — tactile transducer profiles and the in-graph vibration-dose limiter)

- The tactile stem ships 17 primary-source transducer calibration profiles and Shokz air+bone
  routing, inside `[25, 80] Hz` and at or below `-12 dBFS`.
- The vibration dose is now limited on the output the transducer receives. The new
  `fluctara-tactile-dose-v1` `AudioWorklet` (`public/tactile-dose-worklet.js`) sits between the
  ceiling and the transducer. It runs the Rust ISO 2631-1 / ISO 5349-1 limiter of the worklet
  engine, which counts every sample and scales it by a taper that never rises and ends in
  silence at the exposure limit value.
- `createTactileDoseLimiter` verifies the worklet and the engine against the runtime module
  manifest. Tactile output refuses to start without a running limiter, and the discrete
  multichannel attach requires one.
- `setDoseTaperGain` now only caps the limiter's gain. A caller may lower the digital proxy
  limits, never raise them.
- The controller status carries the limiter's last dose report. A profile switch that would
  count dose differently needs a restart.
- Removed: the TypeScript dose tracker, which only the tests used. The browser proof now
  renders the production graph: the gain of a strict-limit render against a default render of
  the same stem starts at 1, never rises, and ends in exact silence. Headphone channels stay
  bit-exact.
- The worklet is compacted and listed in the runtime module manifest like the other worklets,
  and `pnpm test:tactile-dose-worklet` covers it in full.

### Added (2026-12-16 — double-blind beat versus sham studies)

- The study builder offers a double-blind comparison of a binaural beat with
  its matched sham: carrier, beat (0.5 Hz steps) and session minutes, with no
  programmes. Without two qualified programmes it is the only design offered.
- The workspace plays today's concealed session: it loads an opaque ticket and
  the loop, counts the seconds actually played across loop restarts, and
  confirms the session; the period's record unlocks only after that.
- Once the study ends, the workspace lists the revealed arms and checks them
  against the commitment fixed when the study was created.

### Added (2026-12-16 — interactive cognitive tasks on the gamma page)

- The gamma page runs three short browser-timed tasks, a 2-back memory task, a
  Stroop colour task and trail making A, from material drawn with a fresh seed,
  and has the server score and keep each result. It shows the score, the change
  from the first result and the server's note, framed as personal tracking, not
  a diagnosis or a screening.
- When the cognitive results choice is not given, nothing is kept and the page
  points to Privacy.

### Changed (2026-12-16 — personal study records ask for the biometric choice)

- The study workspace shows a notice with a link to Privacy when the server
  refuses a period record, a deviation or adverse-event details because the
  biometric choice is not given, instead of the raw refusal. It explains that a
  stop is still recorded as a fixed note.
- When another tab withdraws the biometric choice, the workspace reloads the
  study, whose health records the server has deleted.

### Changed (2026-12-15 — CI follows the backend after its store and scan corrections)

- The CI backend pin moves to the backend main that carries the account-store and input-scan corrections of 2026-12-14 and 2026-12-15.

### Changed (2026-12-15 — EVS consent in the discovery panel)

- The habituation check clears refused EVS inputs and stale results, links to privacy choices and resets the form on account changes.
- The calibration passport distinguishes biometric and personalisation consent when saving an alpha frequency.

### Changed (2026-12-15 — choices are recorded under each purpose's notice version)

- The privacy page and onboarding send the notice version of the purpose being decided, read from the registry, instead of the version of the whole registry. A registry that does not publish per-purpose versions is still served by its registry version.

### Changed (2026-12-15 — Python 3.14 for the repository checks)

- CI, the development container and the contributor setup use Python 3.14.10
  for the repository checks and for the backend runtime of the end-to-end and
  model qualification jobs, which install the backend's Python 3.14 lock. The
  locked tools are recompiled for Python 3.14; REUSE moves to 6.3.0, which
  ships a wheel, so the development container no longer builds it from source
  and its separate build-backend lock is gone.

### Changed (2026-12-14 — CI follows the backend with strict request contracts)

- The CI backend pin moves to the backend main that enforces strict request contracts on the session, intelligence, protocol, hub and knowledge routes.

### Changed (2026-12-14 — CI follows the current backend)

- The CI backend pin moves to `23d5a015`, the backend that clears the mood journal and tracker when the biometric choice is withdrawn.

### Changed (2026-12-14 — Pull-request real browser suites and backend-pin modularity audit)

- `.github/workflows/ci-product-validation.yml` now runs the real-backend Playwright suites on non-Dependabot same-repository pull requests as well as pushes against the pinned backend checkout, routing fork and Dependabot pull requests (which do not receive Actions secrets) to the synthetic `--grep-invert` fallback while keeping cost benchmarks push-only.
- `scripts/audit-ci-workflow-modularity.mjs` now requires all three backend qualification checkouts across `ci-unit-quality.yml` and `ci-product-validation.yml` to share one full 40-character commit SHA, requires non-Dependabot same-repository pull-request execution for the real-backend browser steps, and restricts the synthetic fallback to fork and Dependabot pull requests.

### Changed (2026-12-13 — dependency and toolchain refresh)

- The app builds with Node.js 26.15.0 and pnpm 12.29.0, in CI and in the development container.
- jsdom 31.2.0, Geist 1.10.0 and the newest patch releases of the test and type packages are in the lock; the PostCSS and Browserslist overrides move to 8.5.35 and 4.29.6.
- The WebAssembly engine is rebuilt from the refreshed Rust lock of the backend.
- ESLint stays at 9, TypeScript at 6, Vite at 8.3.8 and Playwright at 1.65.2.

### Added (2026-12-12 — Nightly browser smoke)

- Verify sign-in, registration and recovery navigation in Firefox and WebKit over local HTTPS each night.

### Changed (2026-12-12 — Browser engine provenance)

- Updated the browser engine record after validation changed in the
  shared EEG processor. Both browser binaries are byte-identical.

### Added (2026-12-12 — Release evidence)

- Identify the application by package URL in the runtime inventory and include the inventory digest in the signed release subjects.

### Fixed (2026-12-12 — SCPN calibration privacy)

- Check the biometric choice before sending typed frequencies. Show how to manage consent or continue without personal inputs.
- Clear the SCPN view and pending input when the browser reports withdrawal from another tab.

### Added (2026-12-12 — static release archive)

- Compare complete same-origin exports from two independent builds, including the service worker and per-route browser policies.
- Sign the matching archive and checksum manifest for public version tags and retain their build provenance.

### Fixed (2026-12-12 — mood journal and questionnaire choices)

- The mood journal checks consent before sending your ratings. Manage this choice in Privacy.
- Withdrawing consent clears your draft and the weekly summary. The tracker refreshes its day and trends without diary entries.

### Fixed (2026-12-12 — tracker self-reports)

- The tracker checks your choice before sending a value or note. You can still view permitted imports when recording is paused.
- Withdrawing permission clears your draft and refreshes the tracker and weekly plan in other open tabs.

### Added (2026-12-10 — a reproducible frontend development environment)

- Open the frontend in a development container with pinned Node.js, pnpm and Python, and install the application from its dependency lock.
- Start development with the Webpack configuration used by the application build.
- Preview dated changelog fragments in the existing Unreleased section before preparing a release.

### Fixed (2026-12-12 — Web Serial)

- Compact and full serial frames now interpret a missing `cardiac.hr` unit as
  `{beats}/min`, preserve explicit `{beats}/min` and `/min`, and reject other
  units before forwarding the frame. Compact EEG still defaults to `uV`.

### Added (2026-12-10 — BrainFlow connections)

- Local BrainFlow connections can assign the modality of shared ExG rows for the current session.

### Fixed (2026-12-10 — live membership checkout)

- Live membership checkout opens the hosted Polar session on the official checkout endpoint.

### Fixed (2026-12-10 — built-in plan lookup)

- The session planner resolves IDs from its own built-in catalogue.

### Fixed (2026-12-10 — phase projection of device telemetry)

- The browser signal engine skips automatic phase projection for device battery readings, electrode impedance and event markers.

### Added (2026-12-10 — public CI runner egress auditing)

- Public workflow events audit outbound connections from the start of each executable job.

### Added (2026-12-10 — public CI security scans)

- CodeQL and dependency review run on public GitHub events. Dependency review checks both pull requests and changes pushed to the default branch.

### Changed (2026-12-10 — browser engine dependency refresh)

- The browser engine and audio worklet ship with rebuilt WASM and matching provenance for the updated Rust lock.

### Added (2026-12-09 — the README shows the REUSE status)

- The repository is registered with the REUSE API, which reports it compliant at the current `main`. The README badge links the API's evidence page for `github.com/anulum/fluctara.com`.

### Changed (2026-12-09 — the README introduces the app to every reader)

- **What the README covers now.** It opens with what the app is, where it runs and how it pairs with the engine, and links to the app, the website, the engine repository, the system map, the workspace guide, the changelog and the security policy.
  - **Workspaces.** A table lists every workspace with its route.
  - **New sections:** who the app is for, how it fits with the engine, privacy, security and integrity, releases, support and governance, citation and a disclaimer.
- **Detail moved into docs/.** The per-workspace guides move unchanged to `docs/workspaces.md`, and the verification notes move to `docs/development.md`; their links now resolve from the new location.
  - **Getting started** uses pnpm and Node 26, as `package.json` requires.
  - **Deployment** stays in the README as it was.
- **Brand.**
  - The README gains the shared header (with the ANULUM mark in its top-left corner) and the logo block with the PROTOSCIENCE and ANULUM marks from the brand kit, licensed as owner-supplied marks (`LicenseRef-Owner-Supplied-Emblem`).
  - The Markdown lint allows the `p`, `a`, `div` and `br` elements the header and logo block need, as the backend does.

### Fixed (2026-12-09 — the commit subject tests clean up after themselves)

- `scripts/check-commit-subject.node-test.mjs` removes the per-test message directories it creates under the system temporary directory, so each run (local or in CI) leaves none behind.

### Fixed (2026-12-09 — the Markdown lint configuration carries its copyright, and CI pairs with the backend's licence fix)

- `.pymarkdown` carries the full licence header, so `reuse lint` reports the project compliant again.
- The CI backend pin moves to `8c57ad6d`, the backend's 0.3.3 release plus its own licence-listing fix.

## [0.3.3] — 2026-12-09

A verification and repository-hygiene release. Account erasure keeps its receipt on screen after the session ends, and the deploy script checks the host prerequisites before any transfer. Spelling, YAML, Markdown and TOML are checked in CI, in preflight and before each commit, with a Conventional Commits check on new subjects; workflow and shell lint and OSV-Scanner join CI. Repository metadata (Zenodo, codemeta, Security Insights, maintainers) is added, the Vitest coverage floors rise to the last measurement, Next.js moves to 16.5.1 with telemetry disabled, and the CI pairs the app with the 0.3.3 backend.

### Changed (2026-12-09 — CI backend pin advanced to the v0.3.3 backend)

- `.github/workflows/ci-unit-quality.yml` and `.github/workflows/ci-product-validation.yml` now check out the backend at its 0.3.3 release commit (`5aa3077b`), so the release pair is tested together.

### Added (2026-12-09 — new commit subjects follow Conventional Commits)

- **A `commit-msg` hook checks new subjects.** `scripts/check-commit-subject.mjs` holds a new subject to `type(scope)!: description`: at most 100 characters, no final full stop, and a type from the backend's list. Merges, reverts and autosquash markers pass. `pre-commit install` now installs it with the source checks (`default_install_hook_types`), and only explicitly staged hooks run on the message.
- **`pnpm commit:subject:test`** runs in CI and preflight and keeps the script at 100 % line, branch and function coverage.

### Added (2026-12-09 — YAML, Markdown and TOML are linted before each commit and in CI)

- **Three linters** now run in the static-analysis job, in `pnpm preflight` and in the tracked pre-commit hooks:
  - yamllint 1.38.0 (`pnpm lint:yaml`);
  - pymarkdownlnt 0.9.42 (`pnpm lint:markdown`);
  - taplo 0.10.0 (`pnpm lint:toml`).
- **Installation and audit:** the Python linters are hash-locked in `requirements-ci-lint.txt`, which `pnpm audit:python` now audits too. taplo is verified against its recorded SHA-256 before it is unpacked. `pnpm test:config-lint` keeps the hooks and CI on one release of each linter.
- **Rules:**
  - `.yamllint.yaml` is the backend's, with pnpm's generated lockfile left out;
  - `.pymarkdown` (JSON5) explains each rule it changes;
  - `.taplo.toml` keeps the backend's four-space style.
- **Workflows:**
  - the long command lines wrap at 120 columns; a trace of each changed step shows the same programs with the same arguments;
  - the inline Python checks became here-documents with the same code;
  - a long regular expression is split into two adjacent raw strings, with an identical syntax tree.
- **Documents:** blank lines around headings and lists. The 0.3.0 release notes had three "Added" sections and two each of "Changed" and "Fixed"; each type is now one section, with every entry kept.
- **Results:** 23 Markdown, 8 YAML and 2 TOML findings before (the lockfile aside), none now.

### Added (2026-12-09 — spelling is checked before each commit and in CI)

- **A spelling gate:** typos 1.53.0 runs in the static-analysis job (the release archive verified at its SHA-256), in `pnpm preflight` (`pnpm lint:spelling`), and in a new tracked `.pre-commit-config.yaml`. That config also runs gitleaks at the revision CI installs, the same releases as the backend's. `pnpm test:spelling` keeps the hook and CI on one release, checks that the archive is verified before it is unpacked, and checks that the vocabulary never rewrites a word.
- **`.typos.toml`:** signed tokens and hex digests in test fixtures are matched as data. The vocabulary names the platform and science terms (`seeked`, the Muse HSI, Hunt–Pointer–Estévez, SwsPlas) and the Slovak words of the message tables.
- **Fixes:** two terse test identifiers were renamed (the serial stream ids and a solfeggio scene).
- **Result:** 147 findings on the previous tree, 0 now.

### Fixed (2026-12-09 — two mixer tests wait for the render request)

- **Two mixer tests no longer fail at random under load.** The mixer fingerprints each render request asynchronously (`audioIntentFingerprint`) before it calls the generator. Two tests ("renders the stereo mix into the player" and "downloads the multichannel ZIP") asserted the generator call right after the click, so a slow digest made them fail; it happened once in CI. They now wait for the call with `vi.waitFor`, as the ZIP test already did for the download.

### Changed (2026-12-09 — the Vitest coverage floors rise to the last green measurement)

- The main Vitest coverage thresholds rise from 95.17/93.16/95.1/96.43 to 95.53/93.58/95.39/96.73 (statements/branches/functions/lines). These are the totals the green CI run 48173063961 measured at `c4eefaf`, floored to two decimals, under the ratchet rule: raise a floor whenever a run measures more, never lower it.

### Fixed (2026-12-08 — the erasure receipt stays visible after the session ends)

- **The receipt stays on /privacy.** After a completed account erasure, the page signs out and clears this browser. The sign-out ended the session, so the page's own redirect to `/login` unmounted the view before it could show the deletion receipt. A real person never saw the per-component result or the Finish button.
- **The page now keeps the erased account's view.** It holds that view across the session's end, with the same key, so the receipt state survives, until the person chooses **Finish: return to sign in**. A partial receipt still offers *Finish: sign out and clear local preferences*, because its session stays live for the retry.
- **Tests.**
  - A new unit test ends the session from inside the sign-out, as the browser does.
  - Chain C1 now asserts the visible receipt on `/privacy`, the missing access cookie, and Finish leading to `/login`, for both of its erasures.
  - With the old page, both chain erasures fail at the receipt.
- **JavaScript.** `javascriptBytes` rises by 307 B, from 2,398,859 to 2,399,166, against the 2,424,832 budget.

### Changed (2026-12-08 — the deploy script checks the host prerequisites before transfer)

- `./deploy.sh` makes one ssh check after the build and before the transfer. It stops when the host has no `node`, and when the host already has `/srv/fluctara-app/.active-release.caddy` but the installed Caddy site (`FLUCTARA_CADDY_SITE`, default `/etc/caddy/sites/fluctara.caddy`) does not import it. Before this, a host without `node` received a full candidate before the helper refused it. With an old Caddy site, the new release went live under the old headers until the header check restored the previous release. A host without a snippet still passes, so the documented first deployment works. The deploy-source suite has three new behaviour tests on the disposable host. The boundary tests now also check where the check goes and which paths it names.

### Documentation (2026-12-08 — host prerequisites for a deployment)

- The README's Deployment section states two prerequisites. The host needs `node`, because the release helper verifies each release's HTML and CSP artefacts there. A changed Caddy site goes in before `./deploy.sh`, because the script checks the live headers and restores the previous release when they differ. It also covers a host without the active-release snippet. A deploy-source test ties the text to the helper's `node` check and to the snippet path that the reviewed Caddy site imports.

### Fixed (2026-12-08 — Vitest no longer collects the node:test metadata and OSV tests)

- `vitest.config.ts` now leaves out `tests/osv-acceptances.test.mjs` and `tests/repository-metadata.test.mjs`, as it already does for the other `node:test` modules in `tests/`. The main coverage run had collected them and failed with "No test suite found". `pnpm test:osv` and `pnpm test:metadata` run them with Node's test runner.

### Changed (2026-12-08 — CI backend pin advanced past the backend's lockfile hygiene)

- `.github/workflows/ci-unit-quality.yml` and `.github/workflows/ci-product-validation.yml` now check out backend `44172c03c24074d86b8e08c64ab2d61756ded8de`. It carries the WebAssembly record that the rebuilt engine in `public/` matches (rustix 1.1.6, pin-project-lite 0.2.19), together with the backend's CI fix-forwards.

### Added (2026-12-08 — OSV-Scanner in the security workflow)

- **New `osv-scan` job.** It installs OSV-Scanner 2.7.1 at the backend's pinned commit through the Go checksum database and runs `pnpm osv-scan`. In one pass it scans `pnpm-lock.yaml`, the Python tool locks and the runtime SBOM against the OSV database.
- **`osv-scanner.toml`** accepts the same two reviewed minimatch advisories (GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4) that `pnpm-workspace.yaml` already ignores for `pnpm audit`. Both acceptances carry their reason and the existing review date, 2026-12-17.
- **`pnpm test:osv`** (`tests/osv-acceptances.test.mjs`, in CI and `preflight`) requires both files to name exactly the same advisories, each acceptance to have a reason and a review date at most 183 days ahead, and the scan to pass the file explicitly. Five mutations each fail it, and the test fails once a review date passes.
- **Registries.** The command-parity configuration records `pnpm osv-scan` as CI-only (it needs the pinned binary and network). The workflow inventory and its pinned count move from 6 to 7 owned jobs.
- **`SECURITY-INSIGHTS.yml`** lists OSV-Scanner beside pnpm audit, pip-audit and Gitleaks, and `pnpm test:metadata` checks its integration flags against the workflow.

### Added (2026-12-08 — Workflow and shell lint in CI)

- **`pnpm lint:workflows`** runs Actionlint 1.7.12, the backend's pinned revision installed through the Go checksum database. It checks syntax, expressions, action inputs and the job graph of every workflow, and runs ShellCheck over each `run` block. `.github/actionlint.yaml` accepts the hosted `ubuntu-26.04` label, which this Actionlint release does not list yet.
- **`pnpm lint:shell`** runs ShellCheck over `deploy.sh` and `scripts/*.sh`.
- **Wiring.** Both commands run in the static-analysis job and in `preflight`, and the command-parity gate accepts them. The workflows and scripts were already clean. A planted invalid expression and a planted unquoted variable each fail the new commands.

### Added (2026-12-08 — Repository metadata: Zenodo, codemeta, Security Insights and maintainers)

- **`.zenodo.json`** and **`codemeta.json`** (CodeMeta 2.0) carry the identity of `CITATION.cff`. `CITATION.cff` now also names the version, the release date and keywords. Neither record claims a DOI, because none exists yet. `codemeta.json` records the declared Node.js floor.
- **`SECURITY-INSIGHTS.yml`** (OpenSSF Security Insights 2.2.0) records the private reporting path from `SECURITY.md`, the hand-made GitHub Releases with no automated pipeline and no registry, and the three scanners the CI security job runs: pnpm audit, pip-audit and Gitleaks.
- **`MAINTAINERS.md`** names the project lead and states the bus factor of 1: the agentic engineering group does the day-to-day work, but only the lead authorises merges, releases, deployments and security responses.
- **`pnpm test:metadata`** (`tests/repository-metadata.test.mjs`, in CI and `preflight`). It makes `package.json` the source of the version that the citation, Zenodo and CodeMeta records name. It holds the security record to the closed 2.2.0 schema: links must name tracked files, and integration flags must match the workflows that run each tool. It checks the bus factor against `.github/CODEOWNERS`. Seven mutations of the records each fail it.

### Changed (2026-12-08 — Next.js 16.5.1)

- **`next` and `eslint-config-next` move from 16.5.0 to 16.5.1**, the current `latest` on npm, installed after the 24-hour release-age cooldown expired (published 2026-12-07T13:04Z and 12:54Z). No advisory affects 16.5.0; this is the upward alignment of the toolchain. `pnpm-workspace.yaml` is unchanged, with no new release-age exclusion.

### Security (2026-12-08 — Next.js telemetry disabled in every build and server run)

- **`dev`, `build` and `start` set `NEXT_TELEMETRY_DISABLED=1`.** Until now no package script, CI workflow or `deploy.sh` disabled the Next.js CLI's anonymous usage telemetry. Every CI build, production deploy build and local run could report to the framework vendor; the build printed its telemetry notice. CI, `deploy.sh` and local work all run Next.js through these three scripts.
- **Test.** `scripts/next-config.node-test.mjs` (`pnpm build:config:test`, in CI) fails when a package script runs the `next` CLI without the setting, or when a new one appears unchecked.

### Security (2026-12-08 — WebAssembly engine after the backend's lockfile hygiene)

- **The shipped main engine** is the backend's reproducible rebuild after its move to rustix 1.1.6 (RUSTSEC-2026-0486) and off the yanked pin-project-lite 0.2.17. Its bytes change at the same size (580,461 bytes), the worklet is byte-identical, and `config/wasm-provenance.json` records both.

## [0.3.2] — 2026-12-08

A sensors and verification release. The browser gains wire parsers and device profiles aligned with the backend: thermal BLE (greenTEG CORE, Cosinuss), the Bluetooth SIG pulse oximeter, health thermometer, battery and device information profiles, Polar Verity Sense PPG and PPI, the Polar H10 breathing surrogate, ocular, myography and ballistocardiography streams. The device manager has an interactive anatomical sensory body map. A withdrawn biometric choice ends the closed-loop run in every tab, and four end-to-end chains (account lifecycle, listening session, biometric consent, purchase to download) run against real backends. The WebAssembly engine is rebuilt with Rust 1.100.1 and serde_json 1.0.157, which closes three advisories; Next.js 16.5.0, Playwright 1.65.2 and pnpm 12.26.0.

### Changed (2026-12-08 — CI backend pin advanced to the v0.3.2 backend)

- `.github/workflows/ci-unit-quality.yml` and `.github/workflows/ci-product-validation.yml` now check out backend `de54c8e0d2ecd08bafcfc5e1173f31fd15ec5fff`, the v0.3.2 release commit. It ships the WebAssembly record that `config/wasm-provenance.json` names, and the end-to-end chains run against the paired backend release.

### Security (2026-12-08 — WebAssembly engine built with serde_json 1.0.157)

- **The shipped WebAssembly engine** is the backend's reproducible rebuild after its move from serde_json 1.0.154 to 1.0.157 (RUSTSEC-2026-0649, RUSTSEC-2026-0650, RUSTSEC-2026-0659), recorded in `config/wasm-provenance.json`: the main engine changes (579,993 to 580,461 bytes); the worklet is byte-identical.

### Added (2026-12-08 — Browser-side thermal BLE parsers aligned with the backend)

- `src/lib/sensors/core-temp-ble.ts` adds the device profiles and wire decoders a browser needs for thermal sensors: greenTEG CORE (CoreTemp BLE Service V2.2, with conditional fields, °F conversion and the 0x7FFF "not available" value), the Cosinuss in-ear sensor over standard Bluetooth characteristics (Health Thermometer 0x2A1C, Heart Rate 0x2A37, and SpO2 and perfusion as SFLOAT), and IEEE-11073 FLOAT and SFLOAT decoding. Golden vectors from the backend's own functions pin them (`src/lib/fixtures/sensorics-t810-thermal-golden.json`). EGG and sweat analysis stay on the backend only. Nothing imports the module yet.

### Added (2026-12-08 — Browser-side sensor profiles and wire parsers aligned with the backend)

- `src/lib/sensors/ocular-lsl.ts`, `myoware-serial.ts` and `vernier-ble.ts` carry device profiles for ocular, myography and cardiorespiratory sensors, together with the local wire parsers a browser needs: Gazepoint Open Gaze v2.0 lines, Movella DOT BLE payloads, MyoWare serial framing, and local-LAN BCG JSON with host and URL validation. Golden vectors generated from the backend's own functions pin them (`src/lib/fixtures/sensorics-t8-golden.json`). Physiological analysis and safety logic stay on the backend only, so nothing in the browser can disagree with it. Nothing imports the modules yet, so the shipped JavaScript does not change.

### Changed (2026-12-08 — pnpm 12.26.0)

- `packageManager` moves from pnpm 12.4.2 to 12.26.0, the current npm `latest`, published on 2026-12-02 and past the minimum release age. CI's `corepack enable` and every local Corepack install read this field. `CONTRIBUTING.md` names the same version. The lockfile is accepted unchanged: a frozen install passes the supply-chain policy, and `pnpm-workspace.yaml` is untouched.

### Changed (2026-12-08 — WebAssembly engine rebuilt with Rust 1.100.1)

- `public/fluctara_wasm_bg.wasm` (579,993 bytes, previously 581,567) and `public/fluctara_worklet_wasm_bg.wasm` (112,009 bytes, previously 113,631) are the backend's reproducible Rust 1.100.1 rebuild. `config/wasm-provenance.json` records them, and the two CI Rust toolchain pins move from 1.98.1 to 1.100.1, as in the backend.

### Fixed (2026-12-08 — Ambient browser harness serves the privacy-choice module)

- `src/lib/api.ts` imports `./privacy-choice` so that it can announce a consent withdrawal at logout, but `tests/ambient/harness-modules.mjs` did not list that module. The browser harness would therefore answer 404 while it loads the API module, and `tests/ambient/harness-modules.test.ts`, which walks the harness's import graph, failed in `test:cov:main`. The module is now listed.

### Fixed (2026-12-08 — Suspended audio output timestamps)

- The visual signal observer reports no host-time mapping while its audio context is suspended, even when the browser retains its previous output timestamp. A running context must provide a current valid timestamp before the mapping becomes available again.
- The browser tests exercise native startup before the first output timestamp, a live mapping, suspension and resumption with an actual AudioContext.

### Changed (2026-12-08 — Next.js 16.5.0 and Playwright 1.65.2)

- `next` and `eslint-config-next` move from 16.4.6 to 16.5.0, and `playwright` and `@playwright/test` from 1.65.1 to 1.65.2. This takes the four open dependency-update requests as one reviewed change. These are the newest releases past pnpm's minimum release age. Next.js 16.5.1 was published on 2026-12-07 and is still inside it, and adopting it now would have meant adding release-age exclusions to `pnpm-workspace.yaml`. In the lockfile, only the transitive packages these four bring move: `sharp` 0.35.6, `@next/safe-image-optimization` 0.0.5, `@swc/helpers` 0.5.24 and `semver` 7.8.6. `config/runtime-sbom.cdx.json` is regenerated, and the production JavaScript is 2,398,757 bytes.

### Added (2026-12-08 — Real C4 purchase-to-download end-to-end action chain)

- **`tests/e2e/purchase-to-download.chain.real.spec.ts` and `playwright.chains-real.config.ts` qualify Chain C4 (`Purchase to download`) on fixed ports `8821` / `3121` alongside Chains C1–C3 across the real built public site, static export (`/library`), disposable API, `runtime.db`, `billing.db`, `webhook-replay.db`, `mail.db`, and paid-asset custody with zero shipped `src/` JavaScript changes.** Exercises the public storefront Instant Calm offer and live `/api/v1/catalogue` (`ETag` / `304`), Polar test-mode (`sandbox`) checkout creation, Standard Webhooks signed `order.paid` fulfilment (with forged-signature `400`, exact replay deduplication, and payload-tamper `409` refusals), single-use download grant redemption and exhausted-grant refusal, browser `/library` encrypted download with `Content-Digest`/`ETag`/SHA-256 WAV integrity verification, decrypted download and canonical purchase-export verification, completed delivery-ticket replay refusal (`410`), shared SQLite G9/G11 billing webhook replay-store enforcement (`webhook_replay` + `billing.db` `webhook_events` + `mail.db` deduplication), public guest purchase recovery-email download with one-use token replay refusal, cross-account bystander isolation, and leftover-state refusal; advances all three CI backend checkout pins in `.github/workflows/ci-product-validation.yml` and `.github/workflows/ci-unit-quality.yml` to backend `149ac6b4489b7f1947d7da87dac55ca31748df3a`.

### Added (2026-12-07 — Real C2 listening-session end-to-end action chain)

- **`tests/e2e/listening-session.chain.real.spec.ts` and `playwright.chains-real.config.ts` qualify the complete C2 listening-session chain against the real static export and real disposable backend stores on fixed ports `8819` / `3119` alongside Chains C1 and C3.** Drives Chromium through `/login` sign-in, compiled protocol route selection (`instant_calm`), delivery receipt creation, HKDF-signed stream token preparation/activation/streaming (with unactivated 403, tampered 401 and bystander 403 refusals), persistent cross-page playback, real native PyO3 `Noise` WAV rendering on `/studio` (with PCM energy decoding and `billing.db` `artifact_sha256` equality), cross-origin-isolated WebAssembly AudioWorklet execution on `/closedloop` loading the worklet through the immutable integrity manifest URL, `>= 60 s` real server-timed delivery closure and automatic reward awarding (`delivery.db` + `runtime.db`), live `/progress` overview verification (`60 XP`, `10 coins`, `1-day UTC streak`, `"First Step"` earned), `/history` safe reconstruction and JSON history export download verification, cross-account bystander isolation, and leftover-state refusal — with zero retries, zero skips, zero mocks of the system under test, and zero shipped frontend JavaScript bundle growth.

### Added (2026-12-07 — Interactive anatomical sensory body map on the device manager)

- Added the in-app anatomical sensory body map contract (`src/lib/sensory-body-map-data.ts`), pure runtime state derivation (`src/lib/sensory-body-map.ts`), and accessible interactive SVG component (`src/components/devices/SensoryBodyMap.tsx`) mounted on `/devices`, covering all 19 measurement and actuation interfaces across anterior and posterior views plus all five closed-loop pathways.
- Reconciled every server-catalogued interface strictly against confirmed backend catalogue rows (`adapter_implemented_unqualified`, `simulated_unqualified`, `operator_access_required`, `not_integrated`), showing an explicit unconfirmed state (`catalog_unconfirmed`) while loading, when the catalogue fails to load, or when no matching integration status is returned, and labelling browser-local audio/visual/microphone/WebSerial/WebHID surfaces explicitly as static browser-surface claims once the catalogue loads.
- Extended `BrowserSensorBusPanel` with an optional `onSnapshotChange` observer so live browser sensor-bus streams (including Polar Verity Sense PMD optical PPG/PPI), quality-gated channels, and biometric consent refusal teardowns reflect immediately on the body map alongside server connections and shared audio playback.
- Documented the surface in `docs/sensory-body-map.md` and added 100 %-coverage Vitest unit and component suites including negative controls for unconfirmed or failed catalogues, operator-access status, reduced motion, and consent-refusal teardown.

### Fixed (2026-12-07 — The static export ships each AudioWorklet once)

- `scripts/write-module-integrity.mjs` now moves every AudioWorklet module of a production export to its content-hashed URL under `_next/static/worklets/` instead of copying it, as it already did for both WebAssembly binaries. The app registers worklets only through `verifyRuntimeModule`, which returns the immutable URL, so the root copies were never loaded. They shipped the same 54,006 bytes twice and pushed the export's JavaScript total over the `javascriptBytes` budget (CI measured 2,425,308 against 2,424,832). The local export now measures 2,370,250. Development preparation (`--dev`, against `public`) still copies and keeps the sources.
- The integrity and worklet-compaction tests check that no root copy remains in a production export and that development keeps its sources. `docs/operations/WEB_RESILIENCE_RUNBOOK.md` states that the export carries each runtime module once.
- The browser specs `tests/e2e/closedloop-worklet.spec.ts` and `tests/e2e/protocol-audio.real.spec.ts` register the closed-loop and vagal worklets through the integrity manifest's immutable URL, as the app does, instead of the root path that the export no longer serves.

### Fixed (2026-12-07 — A withdrawn biometric choice ends the closed-loop run in every tab; the sealed flight export reaches the server; Chain C3)

- **Withdrawing the biometric choice ends the run, wherever it is withdrawn (`src/lib/privacy-choice.ts`, `src/lib/api.ts`, `src/lib/closedloop-session-store.ts`).**
  - **The announcement.** After the server records a withdrawal, `api.withdrawPrivacyConsent` announces it on a `BroadcastChannel`, which reaches every tab of the origin, this one included (`announceWithdrawal`).
  - **What the store does.** On page mount or run start, the closed-loop store listens once per tab (`onWithdrawal`). For `PUR-BIOMETRIC` it:
    - cuts the light (safety stop);
    - erases the safety-flight ring, before the teardown could seal it;
    - ends the run: audio ramps down, the socket closes, and sensors are released;
    - drops the readings and asks for the choice.
  - **Why.** Before this, a withdrawal on `/privacy`, or in another tab, left a running loop with its strap, readings and flight ring in place.
- **The sealed flight export reaches the server (`src/lib/closedloop-session-store.ts`).**
  - **The defect.** The teardown upload of the safety-flight ring was a cookie-authenticated `POST` without the `X-CSRF-Token` echo. The server refused every one (`403 CSRF check failed`), so no flight export was ever stored from the app.
  - **The fix.** It now sends the session's CSRF token.
- **Chain C3, the biometric consent loop (`tests/e2e/biometric-consent.chain.real.spec.ts`, `tests/e2e/synthetic-ble-heart-rate.ts`, `playwright.chains-real.config.ts`).** It runs against the disposable backend on `8820` and the static export on `3120`, with a synthetic heart-rate strap at the Web Bluetooth boundary (Heart Rate Measurement with R–R intervals). The steps:
  1. Grant the choice on `/privacy`.
  2. Seal a worklet run's flight export.
  3. Run the server loop on the strap.
  4. Withdraw mid-run from a second tab. The first tab's run ends, and no reading or export leaves it.
  5. Check the stores: the subject's export is erased and the bystander's stays; the loop mirror becomes a tombstone; later readings and exports are refused.
  6. Re-grant, run a worklet session, and withdraw it mid-run. It seals nothing.
- **Tests.** Unit tests for the announcement (same tab, other purposes ignored, no `BroadcastChannel`), the announcement after a recorded withdrawal only, and the store's erase-and-stop on a withdrawal from any tab. The seal test now requires the CSRF header.

### Fixed (2026-12-07 — Pin Vitest browser port 63315 for backend WebSocket origin parity and remove C1 passkey conditional-mediation click race)

- Pinned `api: { port: 63315, strictPort: true }` on `cymatics-browser` in `vitest.config.ts` (inherited by `vitest.cymatics.config.ts`) and on `ssgf-browser` in `vitest.ssgf.config.ts` so Vitest 5.1's `defaultBrowserPort` shift (`63315` → `23315`) no longer sends browser WebSocket upgrades from an unlisted origin (`http://localhost:23315`) that the pinned backend's `FLUCTARA_CORS_ORIGINS` refuses with HTTP 403 (`write EPIPE`).
- Updated `tests/e2e/account-lifecycle.chain.real.spec.ts` so explicit `"Sign in with a passkey"` clicks on `/login` keep virtual-authenticator `automaticPresenceSimulation` disabled until the button click has fired `abortBackgroundConditional()`, then arm presence before forwarding the explicit `/api/v1/auth/passkeys/authentication/options` request via `route.fallback()` — preventing mount-time conditional mediation from auto-signing in and detaching the button mid-click. Guarded virtual-authenticator teardown in `finally` blocks against closed-target errors so failures and timeouts retain their real stack traces.

### Added (2026-12-06 — Polar Verity Sense PMD optical PPG/PPI/52 Hz ACC and Polar H10 4 Hz EDR surrogate)

- Extended `src/lib/sensors/polar-pmd.ts` with Polar Verity Sense PMD (`55/135 Hz` 4-channel uncompressed and delta-compressed optical PPG, 6-byte optical PPI with blocker, skin-contact, and conventional `[250, 2,000] ms` physiological artefact bounds, and `52 Hz` 3-axis ACC) and Polar H10 causal `4 Hz` uniformly resampled single-lead ECG-derived respiration surrogate (`PolarEdrExtractor`, Moody et al. 1985 amplitude-based method; unvalidated against a respiration reference).
- Registered `ble.polar_verity_pmd_ppg_ppi` in `src/lib/sensor-bus-plugins.ts` (split from `src/lib/sensor-bus.ts` so `/closedloop` and `/calibration` omit the `/devices` plugin catalogue) and wired live Web Bluetooth pairing in `src/components/devices/BrowserSensorBusPanel.tsx`.

### Added (2026-12-06 — Bluetooth SIG standard GATT browser profiles: PLX SpO2 0x1822, Health Thermometer 0x1809, Battery 0x180F, and DIS 0x180A)

- Added `src/lib/sensors/ble-sig-profiles.ts` implementing strict IEEE-11073 16-bit SFLOAT and 32-bit FLOAT decoders (refusing all five special sentinels fail closed), PLX Continuous (`0x2A5F`) and Spot-Check (`0x2A5E`) oximetry parsers, Health Thermometer (`0x2A1C` / `0x2A1E`) Celsius/Fahrenheit parsing, Battery Level (`0x2A19`), and Device Information (`0x180A`) metadata reads with canonical `fluctara.frame.v1` emission.
- Extracted zero-dependency `src/lib/sensor-frame.ts` (re-exported verbatim from `src/lib/sensor-bus.ts`) so non-device routes avoid bundling unused browser sensor transports, registered `ble.plx_spo2_0x1822` and `ble.health_thermometer_0x1809` in `src/lib/sensor-bus.ts`, and wired live pairing and hot-unplugging in `src/components/devices/BrowserSensorBusPanel.tsx`.
- Added unit and panel coverage in `src/lib/sensors/ble-sig-profiles.test.ts`, `src/lib/sensor-bus.test.ts`, and `src/components/devices/BrowserSensorBusPanel.test.tsx` (100 % statements, branches, functions, and lines on the new modules).

### Added (2026-12-06 — Real C1 account-lifecycle end-to-end action chain and CI wiring)

- **`tests/e2e/account-lifecycle.chain.real.spec.ts`, `playwright.chains-real.config.ts` and `tests/e2e/serve-chains-runtime.mjs` qualify the complete C1 account lifecycle against the real static export and real disposable backend stores.** Drives Chromium with a real CTAP2 CDP virtual authenticator across registration, `mail.db` outbox verification, passkey registration and sign-in, Body & Sensory Profile calibration, account/mail preferences, email change with token-free old-address security notice and independent operator approval, receipt-bound machine JSON and plain-text access exports, account erasure, post-erasure sign-in and export refusal, and cross-account bystander export isolation — plus passwordless passkey signup/erasure and fail-closed negative controls (unverified sign-in, tampered token, self-approval, leftover runtime state refusal, and broken store-assertion refusal), with zero retries, zero skips and zero mocks of the system under test.
- **Added `pnpm test:e2e:chains-real` and wired step `e2e-chains` into `.github/workflows/ci-product-validation.yml` (ordered before signal visuals, routing and the `out/` rebuilders, within the 300-line workflow modularity budget) and `config/ci-command-parity.json`.**

### Changed (2026-12-06 — Align Node.js 26, Python 3.12.16 and Vitest 5.1.2 across frontend CI and manifests)

- Aligned all six `actions/setup-node` steps across `.github/workflows/ci-{documentation,product-validation,security,static-analysis,unit-quality}.yml` to Node.js `26` on `actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce` (`v7.2.0`), advanced both `dtolnay/rust-toolchain` pins to `39008827e6b4319a349e9a42dfc90579dd25f1ca` (`# stable`, keeping `toolchain: 1.98.1`), annotated all workflow Action pins with `# vX.Y.Z`/`# stable` comments, and aligned all four `actions/setup-python` steps to Python `3.12.16`, matching `package.json` `engines.node` (`>=26`), `@types/node` `^26.6.11`, `.github/dependabot.yml` and `CONTRIBUTING.md`.
- Upgraded `vitest`, `@vitest/browser-playwright`, `@vitest/coverage-v8` and `@vitest/coverage-istanbul` from `5.0.5` to `5.1.2` so `ServerModuleRunner` decodes cached `globalSetup` modules as UTF-8 strings (`readFile(result.tmp, "utf-8")`) instead of `Buffer`, fixing the `extractInlineSourceMap` `TypeError: code.charCodeAt is not a function` stack-trace crash on failed `globalSetup` hooks; regenerated `pnpm-lock.yaml` and `config/runtime-sbom.cdx.json`.

## [0.3.1] — 2026-12-06

A safety and quality release. The closed-loop page drives the physiological safety supervisor: a latched manual stop ends the session, and hard silence stays latched after a refused ramp. All coverage-exclusion and project-skip markers are gone but one parser-blocking bootstrap directive, the end-to-end specs run on desktop and mobile Chromium, coverage floors follow the coverage really measured, and the shipped WebAssembly engine equals the backend's record of its Rust sources. CI checks the app against the v0.3.1 backend.

### Changed (2026-12-06 — CI backend pin advanced to the v0.3.1 backend)

- `.github/workflows/ci-unit-quality.yml` and `.github/workflows/ci-product-validation.yml` now check out backend `a6db0a3c30927d3710369b31a41354efd7d188b0`, the v0.3.1 release commit. It ships the WebAssembly record that `config/wasm-provenance.json` copies (the safety supervisor and the LSL device-bench types), and the safety supervisor routes the closed-loop page uses. The request bodies the app sends to the changed backend routes still match them: the mixer sends only fields the stricter `MixRequest` accepts, and the app does not use `/ws/evs`.

### Changed (2026-12-06 — Remove all Playwright project-skip hooks so end-to-end specs run on both desktop and mobile Chromium)

- Removed all seven per-project skip hooks that limited these specs to the desktop Chromium project, across `tests/e2e/closedloop-worklet.spec.ts`, `tests/e2e/compiled-session.spec.ts`, `tests/e2e/consumer-output.spec.ts`, `tests/e2e/experiment-studio.spec.ts`, `tests/e2e/privacy-sovereignty.spec.ts`, `tests/e2e/resilience.spec.ts`, and `tests/e2e/session-history.spec.ts`.
- All 18 tests across the seven specs now execute on both `chromium` and `mobile-chromium` (36 passed, 0 skipped), eliminating every skipped-test marker in the frontend repository.

### Fixed (2026-12-06 — Remove coverage exclusions from script CLI entry points)

- Removed all six `node:coverage disable` blocks from `scripts/api-consumption.mjs`, `scripts/audit-ci-command-parity.mjs`, `scripts/audit-ci-workflow-modularity.mjs`, `scripts/check-ambient-fixtures.mjs`, `scripts/frontend-sbom.mjs` and `scripts/verify-live-web-headers.mjs`, guarded `process.argv[1]` in `scripts/web-baseline-gate.mjs` for clean `node -e` module imports, and added real subprocess tests in all six companion `*.node-test.mjs` suites covering direct CLI execution and silent module import at 100 % line, branch and function coverage.

### Fixed (2026-12-06 — A bounded ambient preview stopped during AudioContext resume no longer starts)

- A bounded ambient preview stopped while its AudioContext was still resuming no longer goes on to build and attach a bed; the context is closed instead (`src/components/ambient/AmbientControls.tsx`).

### Changed (2026-12-06 — Remove all V8 coverage-exclusion markers from frontend source modules)

- Removed all 18 `/* v8 ignore */` coverage-exclusion directives across `src/lib/functional-carriers.ts`, `src/components/ambient/AmbientControls.tsx`, `src/components/AudioResources.tsx`, `src/components/studio/StudioProjectEditor.tsx`, `src/components/studio/StudioProjectLibrary.tsx`, `src/components/studio/StudioRevisionAudio.tsx`, and `src/components/studio/StudioWorkspace.tsx`.
- Extracted `checkStudioParameters` in `src/lib/studio-request.ts` so `StudioProjectEditor` validates parameters without a throw/catch non-`Error` fallback, and rejected all-zero inputs before K-weighting in `normaliseLufsDbtp` (`src/lib/functional-carriers.ts`) so `measureBs1770Loudness` returns a finite loudness directly without a dead `null` branch.
- Cleared aborted controller refs alongside aborting them in `AudioResources` and `StudioProjectLibrary`, passed the selected target directly in `AmbientControls` and `StudioRevisionAudio`, and added behavioural tests covering same-tick duplicate clicks, mid-resume preview cancellation, synchronous cancellation during `fluctara-audio-operations-changed`, unsupported generator revisions, and ungated BS.1770 ceiling attenuation. All seven source modules and `src/lib/studio-request.ts` pass at 100% statements, branches, functions, and lines with zero `v8 ignore` markers remaining.

### Fixed (2026-12-06 — Full main-suite test coverage for the safety actuator, store, engine and UI paths)

- Added real tests exercising the safety actuator refusal, timer, haptic, breath-cue and flight-ring paths, the closed-loop session store and worklet engine safety transitions, and the closed-loop page manual-stop, confirmation and erasure controls so the full frontend `test:cov` suite meets every existing whole-main coverage floor without lowering any threshold or adding any exclusion marker.

### Fixed (2026-12-05 — A latched manual stop ends the closed-loop session)

- A manual stop during hard silence destroys the worklet and posts `stopped`. Later ticks and confirmations stay at scale 0. A new session starts unlatched. A stop that is not latched still ramps.

### Fixed (2026-12-05 — Hard silence stays latched after a refused safety ramp)

- When the supervisor refuses the grounding ramp, later heart-rate ticks, manual stops, and confirmations stay at scale 0. They do not post a monitoring decision, and they are not a resume. Audio quanta stay silent.

### Fixed (2026-12-05 — Safety clock follows the absolute audio frame, and a refused supervisor call stops)

- The worklet safety clock is the absolute audio frame, including when the first render is not frame 0. Manual stop, a heart-rate trip, and confirmation use that clock.
- A refused or throwing supervisor call is a fault. The worklet starts the supervisor grounding ramp and posts `safety_fault` with the call name. It does not post the scales from before the refusal. If that ramp call is refused too, later quanta are silent and the posted scales are 0.

### Fixed (2026-12-04 — Server-macro dose stays inactive, and optics rise after resume)

- A `server_macro` run is inactive: there is no worklet supervisor, and the optical scale stays 1. After a confirmed resume the worklet optical scale rises on the 3-second half-cosine and starts at 0.

### Fixed (2026-12-04 — Safety dose tri-state)

- `/session` keeps optical scale 1 while no closed-loop supervisor is running. A running supervisor with no decision yet holds scale 0 and shows "waiting for sensor signal". The first positive decision ramps in over 3 seconds and does not jump. A trip stays at 0, including after the flight record is erased. Haptics return to the open-loop scale only when the run ends. A held 1,1 post before any decision does not clear the waiting state; the first return to 1,1 after a decision is still published.

### Changed (2026-12-06 — Render cymatics result previews with unoptimised Next.js Image)

- Replaced the raw `<img>` element and the lint suppression that allowed it in `src/components/cymatics/Result.tsx` with `<Image unoptimized ... />` from `next/image`, matching `src/components/visuals/VisualGallery.tsx` while keeping `blob:` URLs strictly client-side with zero server round trips.
- Updated `src/components/cymatics/Result.test.tsx` and `src/components/cymatics/Workspace.test.tsx` load helpers to flush `next/image`'s asynchronous `decode()` microtask via `await act(...)`. The full `pnpm test:cov:cymatics` suite (43 test files, 296 tests across jsdom and Chromium) passes at 100% statements, branches, functions, and lines.

### Fixed (2026-12-06 — The main suite's coverage summary kept by CI is the main suite's)

- `pnpm test:cov` ran eight coverage suites on the default `vitest.config.ts`, and each wrote its reports to `output/coverage/main`. The last of them, the worklet suite, overwrote the main suite's `coverage-summary.json`, so CI's `coverage-main-summary-json` artifact listed only the two audio worklets at 100 %. Each of those suites now writes to `output/coverage/<suite>`. A test in `scripts/run-suites.node-test.mjs` fails when two suites of `test:cov` share a reports directory, or when anything but the main suite writes to `output/coverage/main`.

### Changed (2026-12-06 — Live cymatics spectrum over `/ws/cymatics`, with the HTTP route as fallback)

- AudioFollow asks `/ws/cymatics` (action `spectrum`) for the peak of each observed PCM frame. The socket is cookie-authenticated, and its URL carries no token. When the socket does not open or answer within 2.5 s, closes, faults, returns an error, or sends a frame that is not a JSON object, the same frame goes to `POST /api/v1/cymatics/spectrum`. A session change during the request is refused as before.
- `fluctara.ws.cymatics` is `in_app`, and `config/api-consumption.json` lists `WS /ws/cymatics`.
- The `cymatics-browser` Vitest project and the real-browser model server forward `/ws/cymatics` to the real backend. The real-browser spec accepts the spectrum from either transport, and it holds or blocks the socket as well as the HTTP route.

### Fixed (2026-12-06 — A cymatics export without its CSP manifest is refused before it is served)

- `playwright.cymatics-real` failed while the page stayed on "Loading cymatics…". React error 412 is "Connection closed".
- The cause: `next build --webpack` does not run `postbuild`, so `out/.csp-manifest.json` is absent. The static server then sends the baseline CSP, which blocks the inline flight scripts, and hydration never finishes.
- The local model server now exits before listening when that manifest is missing, and names the cause. `pnpm build` still writes the manifest. `pnpm model-runtime:test` proves the refusal, and CI's static-analysis job and `pnpm preflight` run it.

### Changed (2026-12-05 — Main-suite coverage floors raised to the coverage really measured)

- The main Vitest suite's coverage floors in `vitest.config.ts` rise from 92.15 / 90.43 / 92.75 / 93.87 to 95.17 / 93.16 / 95.10 / 96.43 (statements, branches, functions, lines). These are the totals of the last green CI run on main (run 47447146622, commit 0446977), floored to two decimals: 28,983 of 30,452 statements, 20,339 of 21,831 branches, 6,134 of 6,450 functions and 25,017 of 25,943 lines. A floor is raised whenever a run measures more and never lowered. The goal is 100 %; every other coverage suite of the app already gates at 100 %.

### Security (2026-12-05 — Dependency updates; advisories resolved or kept under their reviewed exception)

- `filelock` 4.2.12 → 4.3.3 in the hash-locked audit tools (`requirements-ci-audit.txt`). The lock is regenerated with its documented `uv pip compile` command, upgrading filelock alone. The proposed update's lock had dropped the `pip` and `typing-extensions` pins, so `--require-hashes` installs failed, and it is not adopted as is. This resolves six advisories against filelock below 4.3.0: GHSA-cx2x-xp53-fq3w, GHSA-c7vg-7rqj-fjhq and GHSA-jcf5-mpj4-xfg8 (medium), and GHSA-qg3h-xpfc-449f, GHSA-f65c-c2qh-wf3m and GHSA-57mc-wxv7-332q (low).
- The `@typescript-eslint/typescript-estree>minimatch` override moves from 11.0.8 to 11.0.10. This resolves GHSA-3924-r96c-gp9w (low; a proto key bypasses cache-key weighting in the shared matcher cache, 11.0.6 to 11.0.9), published on 2026-12-04. `typedoc` 0.28.20, the newest stable, still needs minimatch ^10.2.5 and fails with 11, so its 10.2.6 stays under the reviewed, dated exception in `pnpm-workspace.yaml` for GHSA-c859-jr93-m5j4: typedoc never calls `minimatch.escape()`. That exception is to be reviewed by 2026-12-17. The audit test now also refuses a `typedoc>minimatch` override.
- `jsdom` 30.1.0 → 31.0.1 (test environment, a major version) and `@tailwindcss/postcss` 4.3.3 → 4.3.5. Both are development dependencies, so the runtime SBOM is unchanged at 98 components.

### Fixed (2026-12-05 — Vitest failure screenshots stay out of the tree and out of REUSE)

- Browser failures write screenshots under `.vitest/attachments/`. That directory was not ignored, so `git add -A` staged the pictures and `reuse lint` failed because they carry no licence. `/.vitest/` is now ignored. The test plants one unlicensed screenshot only when that name is absent, checks that git ignores it and that `reuse lint` stays green, and afterwards deletes that file only if the test created it. Empty directories the test created are removed with `rmdirSync`. The same screenshot outside that directory fails `reuse lint`.
- The unit-quality artifact `browser-failure-evidence` also uploads `.vitest/attachments/**`. Ten Vitest configs use that default directory; only the main config and the experience-bundles config already write under `output/playwright/`, which the artifact already kept.

### Fixed (2026-12-05 — Project-library transport does not leave a request hanging or deliver late HTML)

- The browser harness replaced its project route on every mode change. A docs fetch that threw left the browser request unsettled, so the catalogue alert never appeared, and a docs response that arrived after the mode returned to the real backend was still fulfilled, so the alert stayed after Refresh. One context route now reads the current mode and always settles the request. Docs HTML is fulfilled only while the mode is still html. `context.route()` can resolve before Chromium is intercepting, so the first catalogue fetch was not aborted and the 5 s poll saw no alert. Abort mode now returns only after a probe fetch has been aborted by that handler. The poll timeout is unchanged and nothing is retried. The duplicate check polls the catalogue with the same explicit 5 s bound as the other real-backend round trips in that file. The assertion is still exactly two new projects. Vitest 5.0.5's default poll is 1 s, and `expect.element` uses that default. The route's response type is the value `fetch` returns and `fulfill` accepts, so Playwright's `Page` type-checks with no cast.

### Fixed (2026-12-05 — The CSP parsers hash inline import maps and speculation rules, as Chromium checks them)

- Chromium checks an inline `<script type="importmap">` and an inline `<script type="speculationrules">` against `script-src`, as it checks classic and module scripts. Both CSP parsers, the build-time `scripts/generate-csp-hashes.mjs` and the streamed `scripts/activate-static-release.sh`, treated them as data blocks and hashed neither, so such a page would have had its import map or rules refused under the strict policy. Both now hash them. They match the two types as Chromium does, case-insensitively and untrimmed. No exported page has either today: on all 61 pages both parsers give the same bodies as before.
- The shared parser corpus states these cases: upper case, an encoded character, padding (a data block), an empty import map and an external one.
- A new Chromium test, `shared script corpus lists exactly the inline scripts Chromium checks against script-src`, checks every corpus case twice, under a policy with neither hash nor nonce for it:
  - without hashes, Chromium must refuse exactly the bodies the corpus lists;
  - with their hashes, it must refuse none.
- On the previous corpus this test fails only for the import map and the speculation rules. With either parser reverted, the node corpus tests fail for those cases.

### Added (2026-12-05 — CI keeps browser failure evidence)

- When the unit coverage job fails, it now uploads the browser failure screenshots that Playwright already writes, together with the owned backends' access logs, as the artifact `browser-failure-evidence`. It keeps them for 7 days and does not upload the backend state files, which hold session tokens. No test, timeout or retry changes. A cold-start timeout on the first "Show signal visuals" click could not be reproduced in 16 cold runs, and its screenshot had been discarded; the next occurrence will carry it.

### Added (2026-12-05 — List of the files that do not yet meet the quality requirements)

- `scripts/non-compliant-files.mjs` writes, at every publication, the files still short of the requirements under four headings:
  - statements, branches or functions the main suite does not reach, from its `json-summary` coverage report;
  - source modules no end-to-end run exercises: a module counts once one of its functions ran, or once it loaded if it has none. The heading says "Not measured" when no end-to-end report is supplied;
  - undocumented public items per file, exactly as `docs:audit` measures them with TypeDoc;
  - lint, type-check and coverage exclusion markers, and skipped or focused tests, in every tracked script, source and test.
- Each heading carries the tracking row passed in with `--rows`. The list names the source revision, marked `+changes` when the tree is dirty, and the SHA-256 of every input.
- `scripts/documentation-audit.mjs` also returns its per-file counts.
- The main suite now writes its `json-summary` to `output/coverage/main`, and CI keeps it as the `coverage-main-summary-json` artifact.
- `pnpm non-compliant-files:test` holds the tool at exactly 100 % lines, branches and functions, without an exclusion marker. It runs real git repositories, real TypeDoc and the program itself. It is part of `pnpm preflight` and of the static-analysis CI job.

### Changed (2026-12-05 — WebAssembly provenance and CI backend pin follow the backend's British-spelled mixer field)

- The backend renamed the opt-in mixer field to `normalisation_mode`. That changed the fingerprint of the Rust sources compiled into the WebAssembly engine, though not its bytes: a rebuild with the recorded toolchain (rustc 1.98.1, wasm-pack 0.15.1) gives every artefact byte for byte. `config/wasm-provenance.json` takes the backend's new record, and only the input fingerprint changes.
- `.github/workflows/ci-unit-quality.yml` and `.github/workflows/ci-product-validation.yml` now check out the backend at `7d6f512edc32b482fb0629e97d78ab3907b0aae3`, whose record this copy equals. The shipped binaries are unchanged.

### Fixed (2026-12-04 — Inline-script CSP parsers agree with each other and with the browser)

- `scripts/generate-csp-hashes.mjs` and the streamed verifier in `scripts/activate-static-release.sh` read `<script>` attributes by their complete names. An inline script that carries `data-src` or another `*-src` attribute is now hashed and verified instead of being skipped as external.
- Both parsers decide the same way whether a script runs. The `type` value is decoded from HTML character references, trimmed, and compared with the JavaScript MIME types or `module`. A type with parameters, JSON, JSON-LD, an import map, speculation rules or plain text is a data block, quoted or not, and an empty `<script></script>` gets no hash. A release built by one parser is no longer refused by the other at activation.
- `validateLiveCspHeader` rejects a live `script-src` hash that no inline script on the served page needs, such as one left over from an earlier release.
- One corpus of 44 cases (`tests/csp-parser-corpus.mjs`) drives the build-time tests, the streamed-activation tests and a Chromium test that compares the corpus with what the browser actually runs. The strict-CSP browser test now also covers the `createScript` Trusted Types sink.

### Changed (2026-12-04 — CI backend pin advanced to the backend that ships these WebAssembly binaries)

- `.github/workflows/ci-unit-quality.yml` and `.github/workflows/ci-product-validation.yml` now check out the backend at `b7e628002c3cdefbb6330adcc293d67eca4ef83c`, the commit whose closed-loop worklet, signal and audio sources built the WebAssembly binaries this app ships, so the real-backend suites run against the same engine.

### Fixed (2026-12-04 — Native documentation for `noise-worklet.js` and CI backend pin update)

- Documented all sample-rate filter constants, coefficient helpers, and processor state fields in `public/noise-worklet.js` with native JSDoc so `pnpm docs:audit` passes well below the existing ceiling without raising `config/documentation-ceiling.json`.
- Updated the pinned backend revision in `.github/workflows/ci-unit-quality.yml` and `.github/workflows/ci-product-validation.yml` to `2602cbea14908c254500ccea6b48e44cbdbafa29`, matching the sample-rate-aware `NoiseConfiguration` API used by `tests/ambient/build-fixtures.py` and the latest backend runtime gates.

### Changed (2026-12-04 — Synchronise WebAssembly binaries and provenance after DSP planner and metering updates)

- Synchronised `public/fluctara_wasm_bg.wasm`, `public/fluctara_worklet_wasm_bg.wasm`, and `config/wasm-provenance.json` with the paired backend tip after the shared FFT planner and streaming loudness/voice-analysis optimisations.

### Changed (2026-12-04 — Zero-allocation stereo acoustic dose ingestion)

- Removed per-sample temporary array allocations inside `AcousticDoseTracker.ingestStereo` (`src/lib/acoustic-dose.ts`) and added a bit-exact golden regression test in `src/lib/acoustic-dose.test.ts`.

### Changed (2026-12-04 — Synchronise main-thread WebAssembly binary and provenance)

- Updated `public/fluctara_wasm_bg.wasm` and `config/wasm-provenance.json` to match the paired backend reproducible build incorporating the signal-processing fixes and opt-in audio mixer/isochronic additions (`public/fluctara_worklet_wasm_bg.wasm` unchanged).

### Fixed (2026-12-04 — Closed-loop loopback admission and worklet frame-origin re-anchoring)

- `assessAudioRouteLatency` in `src/lib/closedloop-worklet-engine.ts` no longer accepts a bare `calibratedLoopbackUnder40Ms: true` as proof of a measured route (the flag is now deprecated and ignored); an explicit positive `calibratedLoopbackMs` counts as the route measurement and sets the output latency, and the 40 ms total-latency limit still applies. `public/closedloop-worklet.js` now counts frames from the first render after start or reset, matching the engine's session frame counter.
- Synchronised `public/fluctara_wasm_bg.wasm`, `public/fluctara_worklet_wasm_bg.wasm`, and `config/wasm-provenance.json` with the paired backend closed-loop worklet build.

### Added

- **Local vocal toning and Bhramari humming WebAssembly biofeedback (`public/vocal-biofeedback-worklet.js`, `src/lib/sensors/vocal-biofeedback.ts`, `src/components/VocalToningPanel.tsx`, `/breathe` tab).**
  - Added a 100%-local integrity-verified AudioWorklet driving the `55–600 Hz` WebAssembly vocal tracker directly inside `AudioWorkletGlobalScope` with zero raw microphone audio egress and zero network calls during capture.
  - Added a lazily loaded `Vocal Toning & Bhramari` tab inside `/breathe` featuring comfortable target pitch presets (explicitly badging `136.1 Hz` as `cultural_tradition` via `EvidencePill`), an isoluminant cymatic resonance ring, live pitch-lock/HNR/jitter/stability/continuity telemetry, and a gently ramped companion reference drone bounded at `<= 0.12` gain.
  - Registered `vocal-biofeedback-worklet.js` in runtime module integrity and worklet compaction scripts, synchronised `config/wasm-provenance.json` and `public/fluctara_wasm_bg.wasm` with the paired backend build, and raised `config/web-baseline.json` `budgets.javascriptBytes` by one 64 KiB step (`2,359,296 → 2,424,832 B`; measured `2,378,610 B`) per owner decision (`planning/FLUCTARA/DECISION_2026-12-04T0011Z_owner_fe_javascript_budget_one_64kib_step_for_a4.md`).

### Changed (2026-12-03 — Dependency updates adopted after the 0.3.0 release)

- React and React DOM move from 19.3.0 to 19.3.1 together, with `@types/react` 19.3.3; `eslint-config-next` 16.4.6 matches Next 16.4.6; `@testing-library/jest-dom` 8.0.0 and `@testing-library/user-event` 14.6.13; `actions/setup-python` 7.1.0 in the four workflows. The runtime SBOM is regenerated.
- `@types/node` stays on 24.x: the types must describe the oldest supported runtime (engines `node >=24`, CI on Node 24), so the Dependabot configuration ignores its major updates.

### Fixed (2026-12-03 — Emergency guidance when crisis contacts fail to load)

- When the crisis contacts cannot be loaded, or the response lacks a field the page shows or lists no contact at all, `/therapy` shows a "Need help now?" box with static guidance: call 112 (EU) or the local emergency number in immediate danger, and contact a crisis line or someone you trust when thinking about self-harm. Before, the page showed only the error, nothing at all for an empty error message, and a malformed response could hide the box or break the page. The wording is the owner's.
- The crisis box has one state, so a failed reload replaces earlier contacts instead of stacking a second box, and the failure detail uses the muted text colour, which is readable on every theme (the amber text was 1.03:1 on the light theme).
- The total web build budget (`config/web-baseline.json` `totalBytes`) rises by one 64 KiB step, from 5,177,344 to 5,242,880 bytes, by the owner's decision of 2026-12-04: main already used all but 231 bytes of it, and the runtime check of the crisis response adds 1,198.

### Changed

- **Real-time AudioWorklet click elimination, atomic SPSC ring admission, panic decoding, and synchronised WebAssembly provenance.**
  - Updated `public/vagal-worklet.js` to retain active outgoing crossfade voices during rapid or overlapping voice changes without stepping or clicking.
  - Replaced `Array.shift()` in `public/ambient-worklet.js` with a fixed 4-slot circular ring buffer and mirrored ambient output across all active output channels (mono or stereo).
  - Removed the stale `setValueAtTime(param.value, now)` call after `cancelAndHoldAtTime(now)` in `src/lib/tactile-stem.ts` to prevent automation-curve clicks.
  - Made multi-slot `SharedArrayBuffer` SPSC packet admission atomic (all-or-nothing) and eliminated wasted seqlock spinning on empty/mid-write snapshots in `src/lib/closedloop-worklet-engine.ts`, and decoded `__wbindgen_throw` panic messages from linear memory in `public/closedloop-worklet.js`.
  - Synchronised `public/fluctara_wasm_bg.wasm`, `public/fluctara_worklet_wasm_bg.wasm`, and `config/wasm-provenance.json` with the backend's bit-for-bit reproducible WebAssembly rebuild.

- **Synchronised main-thread WebAssembly provenance for granular audio engine updates (`config/wasm-provenance.json`, `public/fluctara_wasm_bg.wasm`).** Updated the paired main-thread WebAssembly binary (`540,845 B`) and `config/wasm-provenance.json` input/artefact digests to match the backend's reproducible rebuild after adding the granular environmental mixer path, crest publication, bed-to-carrier ratio balance contract, and `2.0.0` granular catalogue entries (`public/fluctara_worklet_wasm_bg.wasm` remains byte-identical at `116,925 B`).

- **Dedicated `< 120 KB` AudioWorklet WebAssembly binary (`fluctara_worklet_wasm_bg.wasm`).** Switched the real-time closed-loop AudioWorklet engine (`/closedloop`) from the monolithic main-thread WASM bundle (`884 KB`) to the split, zero-import `fluctara_worklet_wasm_bg.wasm` binary (`116,925 B`), registered under immutable content-hashed runtime module integrity and verified alongside the shrunk main-thread `fluctara_wasm_bg.wasm` (`540,845 B`) against `config/wasm-provenance.json`.

## [0.3.0] — 2026-12-03

A consolidation release. The app is cross-origin isolated, and `/closedloop` runs on the local WebAssembly engine by default. Sign-in is passkey-first. Scripts run only by hash, under a Trusted Types policy. Web Bluetooth ECG and EEG, WebHID haptics, sleep cue reactivation and the English and Slovak catalogues are new. The development tooling is clear of the December advisories.

### Changed (2026-12-03 — One more browser resource for the strict-CSP bootstrap)

- The strict hashed CSP moved the UI bootstrap out of an inline script into `/ui-init.js`, one small same-origin, cacheable script on every page. `/sleep` now loads 25 resources, so `config/web-baseline.json` raises the browser `resourceCount` budget from 24 to 25. The transfer, first-paint, load and layout-shift budgets are unchanged; `/sleep` measures 384 kB, 190 ms, 269 ms and 0.002 against 750 kB, 1,500 ms, 2,000 ms and 0.05.

### Added (2026-12-02 — Changes that landed without an entry, recorded for the release)

- **Passkey-first sign-in.**
  - `/login` offers discoverable passkey sign-in, conditional mediation and passwordless registration.
  - `/reset-password` recovers access with a passkey after the email is verified.
  - `/security` enrols passwordless backups and re-authenticates with a passkey, and it refuses to remove the only passkey.
  - The aggregate static-export budget rose by one 64 KiB step for these pages; the JavaScript and per-route budgets did not change.
- **DualSense and Joy-Con haptics over WebHID** in Chromium desktop browsers.
  - Output stays under a −12 dBFS ceiling and follows the live vagal rhythm.
  - It goes neutral at once on screening withdrawal, tactile output off, window blur, page hide, pause, stop or disconnect.
- **Sliced sleep audio playback and the 24-hour cue-reactivation interface,** with fail-closed acoustic safety controls.
- **English and Slovak shell catalogues,** right-to-left layout safety, and colour-vision palettes for cymatics.

### Fixed (2026-12-02 — Changes that landed without an entry, recorded for the release)

- **Overlapping closed-loop frequency commands are matched to their own acknowledgement.**
  - Every start path asks for command generations.
  - A reply to an older proposal never erases a newer pending target, and late replies are ignored.
  - A stop or suppression frame disposes the tone at once.
- **A local language choice is kept** when the account has no saved language.
- **Verified runtime assets stay coherent across releases.** WebAssembly is bound to a content-hashed URL, and the previous manifest and binary are kept for one release.
- **The proxy protects metrics and authenticated API responses.** Metrics are refused at both public front doors, and credentialed or session-setting responses are `no-store`.
- **Partial account erasure resumes after a reload,** and the offline vault lifecycle is hardened.
- **The release script requires scratch space on a separate work volume.**
- **A cancelled neuron-model request no longer overwrites later edits.**

### Security (2026-12-03 — Development tooling clear of the December advisories)

- The override for `@typescript-eslint/typescript-estree`'s `minimatch` moves from 11.0.3 to 11.0.8. That closes GHSA-cf2h-pxjq-68xw (quadratic compile time for long wildcard patterns, fixed in 11.0.7) and GHSA-hqmv-qgp3-jx75 (the global pattern cache retaining large expansions, fixed in 11.0.8). Both affect development tooling only; `minimatch` is absent from the production dependency tree.
- `cross-spawn` 7.0.x moves to 7.1.2, for GHSA-ghv9-86vm-4v8m (command injection when spawning batch files on Windows; reached through eslint). `ws` 8.x below 8.23.0 moves to 8.23.1, for GHSA-37g9-w4hg-h9qr (memory exhaustion through unbounded pong replies; reached through the Vitest browser provider). Both affect development tooling only.
- The GHSA-g3hv-75wg-m249 exception for typedoc's `minimatch` 10.x path was reviewed again on 2026-12-03. typedoc 0.28.20, the latest, still requires `^10.2.5`, and the advisory is still active. GHSA-c859-jr93-m5j4 (the `minimatch.escape()` contract, fixed only in 11.0.8) gets the same reviewed exception for that path, because typedoc never calls `minimatch.escape()`: it escapes with its own `escapeGlob`. The next review of both is due by 2026-12-17. `pnpm audit` now reports nothing beyond these two reviewed exceptions.

### Fixed (2026-12-03 — The Trusted Types and deployment tests run in `pnpm test:cov` again)

- `pnpm ui:init:test` counts the tests of the Trusted Types default policy in `public/ui-init.js` (`scripts/trusted-types.node-test.mjs`) as well as its appearance tests. The file is covered in full again; the threshold is unchanged at 100 %.
- `tests/deploy-source-guard.test.mjs` runs `deploy.sh` against a disposable host again. Since the strict CSP change, a deployment also pulls the retained live release to qualify or verify its CSP artefacts, writes them back, and checks the live headers. The fixture now carries the CSP tool and the web baseline. Its build emits the CSP artefacts as `postbuild` does, `rsync` is the real one with the host prefix removed, and a stand-in records the live header check. New tests cover a retained release whose artefacts verify, a retained release whose pages no longer match them (the deployment stops before cutover), and live headers that fail (the previous release is restored).

### Added (2026-12-03 — Cross-origin isolation in production and the local closed-loop engine by default)

- The web app is cross-origin isolated wherever it is served. `Cross-Origin-Embedder-Policy: require-corp` joins `Cross-Origin-Opener-Policy: same-origin` in `config/web-baseline.json` and in `operations/caddy/fluctara.caddy`. `require-corp` is the owner's decision (2026-12-03). It is the only value that also gives Safari `SharedArrayBuffer`, and the app loads nothing from another site. `api.fluctara.com` sends `Cross-Origin-Resource-Policy: same-site` (`apiSecurityHeaders` in the baseline).
- `scripts/web-baseline-gate.mjs` checks values, not only presence. It refuses a COOP other than `same-origin`, a COEP other than `require-corp`, and an API resource policy other than `same-site` or `same-origin`.
- `pnpm test:e2e:isolation` (`playwright.isolation.config.ts`) loads every exported page in Chromium, Firefox and WebKit. It fails when a page is not `crossOriginIsolated`, lacks `SharedArrayBuffer`, or has a subresource refused by COEP or CORP. A control page on two origins of its own proves that each engine's refusal is detected. CI and `pnpm preflight` run it.
- `/closedloop` starts on the local WebAssembly `AudioWorklet` engine when the page is cross-origin isolated:
  - it defaults to `0.1 Hz RSA`, which needs no `/ws/closedloop` socket;
  - SWS PLAS and θ–γ PAC are offered first only when a measured wired route is under 40 ms;
  - without isolation it falls back to the server macro and says why.
- The session lives in a module store (`src/lib/closedloop-session-store.ts`) instead of the page, so playback continues while you visit `/cymatics`; it ends on Stop, on the audio bar, or on sign-out. The store:
  - lends its live `AnalyserNode` to the visualiser;
  - tracks which worklet slots (`0..3`) each sensor transport owns, so unplugging one never clears the other's;
  - disconnects a device chooser that resolves after Stop or after the page closed;
  - pairs WebSerial sensors as well as BLE ones. ECG, motion and PPG channels claim no worklet slot.
- The store keeps the command-generation protocol of the server macro (`ClosedLoopCommandFence`): a tagged `frequency_update` retunes the tone only after the server acknowledges its generation, an acknowledgement is matched to its proposal by `command_id`, only `accepted: true` accepts, and a refused generation drops its pending proposals. The fence now belongs to one socket, also across a reconnect, so a refusal in one run no longer fences the next run's lower generation. A server `stopped` frame ends the run without answering it and closes the socket; paired sensors stay paired while a `/closedloop` page shows them and are released when none does.
- The page keeps the dual-lens instrumentation panel, the evidence pill, the pinned output sink for the wired route (listed again on `devicechange`), the saved loopback calibration passed to the worklet, and the body-worn tactile stem driven by the active engine's multichannel output.
- `AudioFollow` can follow the active `/session` or `/closedloop` analyser, reached from the `Live cymatics` link on the audio bar, as well as a local file. Consent is bound to that playback and is withdrawn when the source stops or is replaced. Spectrum observations still go to `POST /api/v1/cymatics/peak`. Moving them onto `/ws/cymatics` is a separate change, which needs browser tests against the real backend.
- `/progress` mounts `DiscoveryIntelligencePanel`. It reads `GET /api/v1/discovery/{insights,dose,dose/prior-timing,washout/remaining}` and posts to `/api/v1/discovery/reproducibility` and, behind `PUR-BIOMETRIC`, `/api/v1/discovery/polyvagal`. Blank or malformed EVS and HRV entries are refused before conversion, and too little data is shown as `Insufficient data`.

### Fixed (2026-12-03 — The documentation, header and API-consumption gates pass again)

- `pnpm docs:audit` passes again. Items that recent changes left undocumented above their files' ceilings are documented: the CSP artefact summary (now a typedef), the static export server, passkey fields, combined abort signals, closed-loop frequency updates, the DualSense and Joy-Con connect results, the offline vault, the QRS filter and interval limits, the Muse characteristics, and the OpenBCI parsers. No ceiling changed.
- `pnpm web:headers:test` is back at 100 % branch coverage. A test sends a route without any `Content-Type` and expects the mismatch report.
- `pnpm api:consumption:test` pins all nineteen operations of the sleep client, now including audio rendering and the TMR plans, each with its verb.
- `scripts/generate-csp-hashes.mjs` no longer hides `qualifyLegacyRelease` and its command line from coverage. The release activation tests exercise both.
- `tests/e2e/multichannel-tactile.spec.ts` passes again. Since the Trusted Types default policy (2026-12-02) refuses script text inserted into the page, the spec loads its production bundle as an init script instead of a script tag. The policy is unchanged.

### Added (2026-12-02 — Polar H10 ECG and Muse 2/S EEG over Web Bluetooth)

- Chromium browsers can pair a Polar H10 strap (130 Hz ECG with beat-to-beat R-R intervals, plus 3-axis acceleration) and a Muse 2 or Muse S headband (four EEG channels at 256 Hz, with optional 64 Hz PPG and motion) from the devices page. Their frames reach the sensor bus as `fluctara.frame.v1`, and the panel reports electrode contact loss and a dropped radio link.
- R-R intervals come from an online Pan-Tompkins QRS detector in its own module (`src/lib/sensors/ecg-qrs.ts`). An interval is reported when it fits the running rhythm or when consistent neighbours confirm it, so a missed or an extra beat is held back instead of being reported as a wrong interval. The detector also finds the first beat when the stream starts after its warm-up, and recovers after a large artefact.

### Security (2026-12-02 — Inline scripts run only by hash, and script URLs pass a Trusted Types policy)

- The Content-Security-Policy no longer allows `'unsafe-inline'` scripts. The export step writes a SHA-256 hash for every inline script of every page (`.csp-manifest.json`, `.csp-headers.caddy`), and Caddy sends each route its own hashes.
- The browser enforces Trusted Types (`require-trusted-types-for 'script'`). `public/ui-init.js`, the parser-blocking script at the top of every page's body, registers the default policy before the page content, hydration and the service-worker registration: it admits only the shipped same-origin scripts and Next.js chunks, and refuses dynamic script text and HTML.
- Release activation and rollback verify that each page's inline scripts match the hashes and that the policy equals the deployment's own base policy (`config/web-baseline.json`). A missing, stale, tampered or mismatched manifest stops the cutover, also when the helper runs over SSH.

### Fixed (2026-12-02 — The sleep journal stays in place on mobile)

- The navigation applies dyslexia-friendly letter spacing from first paint. The offline vault cleanup notice stays visible and offers a retry without shifting the page.

### Added

- Added Chromium browser OpenBCI Cyton (8-ch 250 Hz) and Cyton+Daisy (16-ch 125 Hz) 33-byte ADS1299 binary WebSerial driver (`src/lib/sensors/openbci-cyton.ts`), OpenBCI Ganglion (4-ch 200 Hz) 18/19-bit delta WebBLE driver (`src/lib/sensors/openbci-ganglion.ts`), and FTDI/CP2102/CDC-ACM WebUSB serial bridge (`src/lib/sensors/webusb-serial.ts`) wired into `BrowserSensorBus` and `BrowserSensorBusPanel`.

- 2026-11-26: Synced `public/fluctara_wasm_bg.wasm` and `config/wasm-provenance.json` with the backend `WasmArtifactPipeline` (Online ASR `>= 8 ch`, 4-ch micro-veto fallback, AC-RMS-normalised constant-trace IMU-RLS/NLMS motion canceller, and packet-buffered adaptive `50/60 Hz` mains notch; rebuilt reproducibly on `rustc 1.98.1`), and advanced the static export `totalBytes` budget in `config/web-baseline.json` by one 64 KiB step (`4,521,984` to `4,587,520` B; all JS/CSS/HTML ceilings unchanged).
- 2026-11-26: Added TypeScript parity helpers for native monaural beats and phase-locked `Spatial-AM` (`src/lib/audio-dsp-parity.ts` and `.test.ts`), added opt-in `monaural` and `spatial_am` kinds to `public/tonal-worklet.js` with direct worklet tests in `tests/tonal-clock.node-test.mjs`, and reproducibly rebuilt `public/fluctara_wasm_bg.wasm` (`config/wasm-provenance.json`) exporting `WasmMonauralBeatGenerator`, `WasmSpatialAmProcessor`, `WasmVirtualBassProcessor`, `WasmLookaheadTruePeakLimiter`, and `WasmSymmetricDcBlocker`.
- 2026-11-26: Added Neo-Riemannian 5-limit Just-Intonation Tonnetz root-anchored triad ratio mirror and governance metadata (`src/lib/functional-carriers.ts` and `.test.ts`), synced `public/fluctara_wasm_bg.wasm` and `config/wasm-provenance.json` with `WasmTonnetzHarmonyEngine` (`rustc 1.98.1`), preserving the `4,521,984` B static export `totalBytes` budget (`4,500,482` B measured; all JS/CSS/HTML ceilings unchanged).
- 2026-11-26: Added `src/components/AcousticSpaceSelector.tsx` (and unit tests; component is ready to mount in the Dual-Lens Cockpit and audio studio surfaces, not yet mounted on a route) disclosing deterministic synthetic modal room provenance (`fieldRecording: false`) and `cultural_tradition` / `mathematics` badges across nine microtonal tuning lattices, alongside the reproducibly rebuilt `public/fluctara_wasm_bg.wasm` (`config/wasm-provenance.json`) exporting `WasmPartitionedConvolver`, `WasmStereoPartitionedConvolver`, and `wasm_tuning_lattice_frequency_hz`, and advancing the static export `totalBytes` budget by one 64 KiB step (`4,521,984 -> 4,587,520` B; `4,524,967` B measured; all JS/CSS/HTML ceilings unchanged).
- 2026-11-26: Synced `public/fluctara_wasm_bg.wasm` and `config/wasm-provenance.json` with the backend `CompiledKuramotoV2` (`WasmCompiledKuramotoV2`) four-organ Stuart-Landau multi-organ oscillator engine (rebased onto SSPE and rebuilt reproducibly on `rustc 1.98.1`), and advanced the static export `totalBytes` budget in `config/web-baseline.json` (`4,390,912` to `4,456,448` B; all JS/CSS/HTML ceilings unchanged).
- 2026-11-26: Wired causal SSPE Kalman phase forecasting (`SspePhaseForecaster`, default unit-independent `AdaptiveRms` scaling across V and µV streams) and posterior circular phase-variance `Hold` gating into `public/closedloop-worklet.js`, `src/lib/closedloop-worklet-engine.ts`, and the reproducibly rebuilt `public/fluctara_wasm_bg.wasm` (`config/wasm-provenance.json`), staging SSPE parameters zero-allocation through the linear-memory staging buffer (`closedloop_worklet_configure_sspe_from_staging`) and exposing `query_sspe_variance` (`closedloop_worklet_sspe_last_variance_rad2`).

- 2026-11-23: synchrony readout, host-led adaptation, and room history with host deletion on `/session/together`:
  0.1-step room synchrony band (`−1` to `+1`, shown after about 3–4 minutes of shared scores) in the response card
  and host responses panel (`group_sync` frames and `room_status`/`responses`), host-only live adaptation of protocol
  or playback intensity (`0.5`–`1.5×`, WebSocket `adapt` primary with `POST /api/v1/sessions/group/rooms/{id}/adapt`
  fallback) scaling local audio gain smoothly within each listener's own volume without exceeding `1.0` or overriding
  mute while cleanly reloading on protocol switches, and past collective rooms (`GET /api/v1/sessions/group/history`)
  with member seat removal (`leave`) and host deletion of waiting or ended rooms (`DELETE /rooms/{id}`, WebSocket
  `delete`, and `room_deleted` broadcast handling).
- 2026-11-23: consent-first response sharing, self-report and host responses overview on `/session/together`:
  separate EVS (`none` / `aggregate` / `host` / `room`, with inline `/privacy` link on `PUR-BIOMETRIC` refusal and
  REST fallback offline/after end) and self-report sharing scopes (`none` default, no biometric choice required),
  1–5 live calm/alert ratings, active/paused/post-session check-in notes (`<= 280` characters, disclosed as visible to
  writer and host only), released 5-point EVS and 0.5-point calm/alert room bands polled on the 30-second tick and
  refreshed immediately on scope/leave/check-in events, and the host-only responses panel
  (`GET /api/v1/sessions/group/rooms/{id}/responses`).
- 2026-11-22: `/session/together` collective listening rooms for two to ten participants on a shared server clock
  (`ping`/`pong` offset estimation, synchronised start countdown, host pause/resume/end, participant leave, host-only
  six-character join code, confirmed-friend invitations, friends' open rooms, room notes, automatic pause and
  bounded-backoff reconnect on socket drop, and synchronised protocol playback through the listening client; presence
  and timing only, with no biometric readings collected or sent).

- 2026-11-21: a rendered gamma or vagus WAV can play 20, 30 or 40 dB above the listener's hearing threshold
  (`src/lib/level-targeting.ts`, `src/components/LevelTargetControl.tsx`). The render's `X-Fluctara-Carrier-Hz` and
  `X-Fluctara-Carrier-Level-dBFS` headers give the delivered level; the poorer ear's passport threshold at the carrier
  (interpolated in log₂ f, nearest tone outside the measured range) sets the target. The option needs the
  personalisation choice and the listener's confirmation of the hearing check's output device, and it only caps the
  player's output (`AudioGraph.setLevelCeiling`): a render quieter than the target plays unchanged and says so.
- Portable Studio experience bundles (`src/lib/experience-bundle-safety.ts`,
  `src/components/studio/ExperienceBundleExport.tsx`, `src/components/studio/ExperienceBundleWorkspace.tsx`): optional
  signed `exploratory` and `cultural` claim classifications in `rights.json` (preserving six-key v1 byte identity when
  omitted), local sensory-modulation, audiovisual scene-cut and unverified-clinical-claim screening before opening a
  bundle, and unconditional browser RIFF WAV `data` SHA-256 verification against `receipt.json`'s
  `canonical_pcm_sha256`.
- Body-worn 25–80 Hz tactile transducer stem on `/vagus` and `/plans` (`src/lib/tactile-stem.ts`,
  `src/components/TactileStemPanel.tsx`): opens an independent secondary `AudioContext` routed via `setSinkId` to a
  listener-selected non-default audio output device so the primary headphone stream keeps exact PCM parity with server
  Studio exports; derives the stem from the active session rhythm through a 25 Hz Butterworth high-pass and cascaded
  4th-order Linkwitz-Riley 80 Hz low-pass with 12 ms `AudioParam` ramps and a `WaveShaperNode` hard ceiling at
  `−12 dBFS`; gates each session on all four somatic contraindication checks (pacemaker/ICD, acute venous thrombosis,
  pregnancy, contact-site skin conditions), mutes immediately on reduced motion or hidden pages, and stays absent where
  `AudioContext.setSinkId` is unavailable.
- `/session` protocol and compiled-route playback now survive route navigation together with their delivery evidence:
  module-level `session-delivery`, `session-catalogue` and `shared-audio-player` stores hold the compiled route,
  server receipt, `HTMLAudioElement`, Web Audio graph and prepared stream lease outside the page, report play, stop and
  natural completion directly to `session-delivery` so receipts close and rewards are requested even when a session ends
  on another page, link the persistent bar back to `/session`, close active visual-dose channels if `/session` is left,
  and stop both players on sign-out or account change.
- `pnpm ci:commands` proves from the files that preflight and CI run the same commands
  (`config/ci-command-parity.json` records the CI-only and manual ones with reasons), that every package script and
  named test configuration is reached, and that no workflow lets a failing command pass (`continue-on-error`, a shell
  override, `|| true`, `set +e`). It runs in the static analysis CI job and in preflight with its 100 % calibration
  (`pnpm ci:commands:test`).
- A CycloneDX 1.6 SBOM of what the app ships (`config/runtime-sbom.cdx.json`): the production dependencies and
  everything they pull in, as the lockfile resolved them, with package URLs, integrity hashes and the dependency
  graph; optional-only packages are scoped `optional`. `pnpm runtime-sbom` fails on drift from `pnpm-lock.yaml`
  (`--write` regenerates it) and runs in the static analysis CI job with its 100 % coverage calibration
  (`pnpm runtime-sbom:test`).
- `/plans` sessions appear on the lock screen and in the system media controls with the plan's title, play state and
  position; pause, resume, seek and stop there act like the page's own buttons, and the controls disappear when the
  session stops.
- `/session` playback (the protocol player and the compiled-route player) shows the same lock-screen and media-key
  controls with the protocol's name or "Compiled session"; they appear on the first play and disappear on Stop or at
  the end. Rendered and streamed audio played through the shared player also asks for a playback audio session and
  resumes after a system interruption while it is still playing.
- The live vagal rhythm on `/vagus` shows on the lock screen while it plays; because a live voice has no pause or
  timeline, the lock screen offers only pause and stop, and both fade it out as the page's Stop does. Its audio context
  plays as playback audio and resumes after a system interruption while the voice runs. A rendered vagal WAV is titled
  "Rendered vagal rhythm" on the lock screen.
- `/breathe` offers optional vibration cues where the browser can vibrate: one pulse at the start of breathing in, two
  at the start of breathing out, none on holds. The choice holds for one session (Stop or another pattern clears it and
  silences any pulse), sends nothing while the page is hidden or motion is reduced, and comes with the advice to keep
  the phone at least 15 cm from a pacemaker or implanted defibrillator.
- The studio's saved-timeline preview shows the timeline's title on the lock screen while a revision plays; pause,
  resume, seek and stop there use the preview's own transport and, like its buttons, wait while a command runs.
- The ARSIS tone player on `/arsis` and the rendered protocol audio on `/protocol-audio` show the same lock-screen
  controls, titled with the tone's aim and frequency or the protocol's name, driving the players' own transport.
- A bar at the bottom of every page shows the session that is playing, with its title, elapsed and total time, Pause
  or Resume where the session can continue, and Stop; it drives the player's own controls and disappears when the
  session ends. One session plays at a time: a player that starts, or resumes, pauses the one already playing (a live
  vagal voice fades out instead) and takes over the lock screen, the media keys and the bar, which return to the
  earlier session, paused, when it stops. Where the browser offers the Screen Wake Lock API, "Keep screen
  on" holds the screen on for the current session while it plays, lets it turn off on pause, Stop or untick, asks
  again when the page is shown again, and says so when the browser declines.
- A `/plans` session keeps playing while the listener moves to other pages. The bar links back with "Open session";
  on return the page shows the running session again with its plan, position, volume, balance and background
  (the background controls show what the session plays instead of the saved choice). The session stops when the
  account signs out or another account signs in, and the next account starts from the default choices.
- Calibration tones (headphone check, hearing test, tinnitus match) start in silence: a listening session still
  playing, such as a plan kept playing from another page, is paused and the tone waits 100 ms for it to fall silent;
  the session stays paused until the listener resumes it.
- Session playback asks for a playback audio session where the browser offers the Audio Session API (iOS), so it keeps
  sounding with the ringer switch on silent and after the screen locks. After a system interruption such as a call, a
  playing session resumes when the interruption ends or when the page is shown again; a session the listener paused
  stays paused.
- A paid plan that allows offline use keeps one server-signed listening lease in this browser
  (`fluctara_offline_listening_lease_v1`), so a local plan can still start after a reload without a connection. The
  lease is checked with Ed25519 against the keys the server lists, is bound to the signed-in account, lasts at most
  24 hours, admits plans up to its signed duration, and is renewed once half of it has run. A device clock set back
  more than 5 minutes before the last check is refused. A browser without Ed25519 in Web Crypto, or a server without
  signing keys, keeps the previous online-only behaviour. The lease is removed when the account changes, on sign-out,
  and by the privacy page's clearing controls (new store "offline listening lease").
- Where local sessions start (`/plans`, the ARSIS tone player and the studio's timeline preview), a plan that allows
  offline use shows until when this browser's offline lease lets a local session start without a connection, and for
  sessions up to which length, or that an offline start after a reload is unavailable in this browser. Without a
  connection the allowance says that the lease still admits a local session instead of asking for a connection.
  Streamed audio on `/session` shows no such line, since it never starts offline.
- A reload while the browser reports itself offline keeps the account this browser last confirmed instead of signing
  it out locally; the session is confirmed again as soon as the connection is reported back. A failed session read
  while the browser reports a connection still clears the account.
- The studio's quick render offers the passport's alpha frequency (measured from EEG or entered by the listener) as
  the binaural beat or isochronic pulse, on the 0.1 Hz step of those fields; it is filled in only when the button is
  pressed.
- `/plans` offers, when the calibration passport holds an alpha frequency measured from EEG or entered by the listener,
  to tune the selected plan's alpha scenes (binaural beats and isochronic pulses from 8 to 13 Hz) to that frequency.
  The option is off until ticked, names the value and how it was obtained, and leaves every other scene, carrier,
  amplitude and timing as authored; a population estimate is not offered.
- `/studio` shows the calibration passport summary (measured anchors, hearing thresholds, headphone check, resonance
  rate, display link) with a link to `/calibration`, as `/plans` does.
- `/plans` summarises the calibration passport (measured anchors, hearing thresholds, headphone check, resonance rate,
  display link) with a link to `/calibration`; the onboarding completion screen links to it as well.
- Interaural balance from the calibration passport: the shared player's per-ear chain takes peaking cuts
  (`AudioGraph.setEarCompensation`, never a boost), and `/protocol-audio` offers "Balance my ears" when the hearing
  thresholds differ by at least 6 dB between the ears at a tone (cut of the better ear, at most 12 dB, one octave
  wide), only while the personalisation choice is granted and only when ticked. A passport headphone check that found
  a mono downmix raises a warning on binaural renders.
- Optional background soundscape controls (`AmbientControls`) on `/plans`, `/session` and `/studio` with
  `Off`, the seven qualified `30 min` (`1.0.0`) and `8 h` (`1.1.0`) sources, disabled withdrawn entries, `[-48, 0] dB`
  requested level, opt-in per-account device preference storage, bounded `8 s` preview, calm non-alarming fallback
  notices, and `X-Fluctara-Listening-Admission` chunk metering so 8-hour sessions do not exhaust the daily HTTP request
  budget.
- Functional harmonic carrier workbench (`FunctionalCarrierPanel`) on `/plans` and `/studio` alongside deterministic
  browser/native `1/f^alpha` velvet-pink envelopes, 3-voice harmonic binaural triads, IEC 61672-1 Class-1 A-weighted
  `LAeq` dose projection (`AcousticDoseTracker`), `-16 LUFS` / `-1 dBTP` mastering, and explicit `cultural` /
  `exploratory` claim-stage badges (`POST /api/v1/audio/functional-carrier`,
  `POST /api/v1/audio/functional-carrier/metrics`, `GET /api/v1/audio/functional-tunings`,
  `GET /api/v1/audio/soundscape-library`).
- Resonance breathing test on `/calibration`: a Web Bluetooth heart-rate strap feeds beat-to-beat intervals into the
  breath pacer's sweep (`/api/v2/breath-pacer/resonance/test/*`), the page paces each stage as the server prescribes
  and sends five-second batches, then reports the resonance rate and whether the passport recorded it as measured
  (`measured_hrv_sweep` needs the biometric and personalisation choices and a score at every rate). Stopping cancels
  the run; late answers are ignored.
- The calibration passport reaches two more pages, only on request: `/protocol-audio` offers the stored tinnitus
  match (tinnitus render) or resonance breathing rate (HRV render) with its provenance and date and a "Use this value"
  button, inside the field's bounds only; `/breathe` lists "Your resonance breathing" at the stored rate without
  selecting it. The `/calibration` hint no longer says the resonance test runs on the Breathe page (the app has no
  resonance-test interface yet).
- `/calibration` links the passport to an instrument-measured display profile of the account: the validated profile
  list (`GET /api/v1/capabilities/visual-calibrations`) marks the linked and the expired profiles, a link records the
  profile's measurement time with the exact profile revision (`visual.sha256:<digest>`) as its source, and the link
  can be removed. A profile list that cannot be read is reported in its own section.
- Calibration passport page (`/calibration`, Account navigation, English and Slovak) on
  `GET`/`POST`/`DELETE /api/v1/calibration/passport`: a headphone channel and phase check, an adaptive per-ear
  hearing-threshold staircase at 1000, 2000, 4000 and 500 Hz capped at −20 dBFS, and an optional tinnitus pitch and
  loudness match. Each result is saved as a new revision against the revision read; server-measured alpha frequency
  and breathing resonance are carried forward untouched. A missing personalisation choice links to Privacy and data.
  `pnpm test:cov:calibration` holds the workflow at 100 % coverage.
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

### Changed (2026-12-02 — One more 64 KiB step for the aggregate JavaScript budget)

- The OpenBCI Cyton, Daisy and Ganglion browser adapters bring the static export's aggregate JavaScript to 2,302,266 B, over the 2,293,760 B budget. `config/web-baseline.json` raises `javascriptBytes` by one 64 KiB step, to 2,359,296 B. The total, CSS, largest-script, route-HTML and browser budgets are unchanged.

### Fixed (2026-12-02 — The sleep journal stays within its first-load request budget)

- Opening the sleep journal defers account time-zone initialization. The journal keeps its own clock preferences, and the account's browser default is initialized on a later application route.

### Fixed (2026-12-02 — Pages no longer load the colour-vision palette tables)

- The shell's accessibility settings read the colour-vision mode through the full cymatics palette module, so every page loaded that module as an extra script (5.8 kB) and `/sleep` loaded 25 resources against its budget of 24. The mode reader now lives in a small module that both the shell and the cymatics palettes use; only cymatics pages load the palette tables.

### Fixed (2026-12-02 — The time-zone setting keeps its wording)

- Moving the English shell text into its own catalogue reworded three time-zone strings: the button read "Use this time zone" instead of "Apply time zone", and the hint and error text changed too. The original wording is restored, which the setting's tests and the end-to-end preference journeys rely on.

### Fixed (2026-12-01 — The tonal worklet plays only audible tones, at most -1 dBFS)

- **Tones.** A tone update was accepted anywhere up to Nyquist, so 20.5 kHz played at 48 kHz, and a tone below 20 Hz was accepted too. Tone updates outside [20 Hz, min(20 kHz, 0.45 × sample rate)] are now ignored, and the oscillator keeps its tone; clamping a stray value would play a loud tone at the band edge instead.
- **Configuration.** A voice configured outside that band stays silent until updates give both oscillators an in-band tone. Each recovered oscillator starts directly on its first legal tone, never gliding up from 0 Hz, and the voice then ramps to its requested level.
- **Level.** The amplitude, from the configuration or an update, is held at −1 dBFS (0.891).
- **Scope.** The limit applies to the oscillator tones: an isochronic pulse still adds sidebands around its carrier.

### Fixed (2026-12-01 — Finite API deadlines include the response body)

- The 15-second limit covers finite JSON and error bodies, including a single existing authentication retry. Privacy exports use the same header budget and a 15-second inactivity limit during transfer. Caller cancellation closes a stalled read and works in supported browsers that lack `AbortSignal.any`.

### Fixed (2026-12-02 — Cancellation works across the supported browsers)

- Audio render and result requests, findings, progress, sleep and Together use the same abort-signal fallback as the core client. These operations preserve caller cancellation and their existing timeouts on browsers without the native combiner.

### Fixed (2026-12-01 — The closed-loop worklet keeps telemetry off the audio thread and never emits stale or unset samples)

- **Telemetry.** With the shared telemetry seqlock in place, the worklet still posted a telemetry message every 18 quanta. That ran an `Array.from` and a structured clone inside `process()`.
  - It now posts only when there is no `SharedArrayBuffer`.
  - `onTelemetry` is fed from a 48 ms main-thread poll of the seqlock instead, once per new snapshot. The poll stops with the session.
- **Rendering.** The engine renders at most 4,096 frames per call and returns 0 when it refuses, but `process()` ignored that result.
  - A longer quantum copied unset values (NaN) after frame 4,096. A refused render copied the previous quantum's samples.
  - Quanta are now rendered in chunks of at most 4,096 frames, each at its own clock time, and a refused chunk is written as silence.
- **Staging.** Staging sensor samples wrote into a view that a growing WASM memory could have detached, which dropped the samples silently. Every view is now rebound after each ingest call, both on the MessagePort path and on the shared ring.

### Fixed (2026-12-01 — The clock suite covers the noise worklet's re-anchor)

- The coverage gate `test:tonal-clock` measures `public/noise-worklet.js`, but the bounded catch-up left its re-anchor unexercised there. Line coverage was 94.61 % against a 99 % gate, and function coverage 89.47 % against 100 %.
- A shipped-processor test in `tests/studio-export-worklet-clock.node-test.mjs` now covers:
  - 4,096 missed frames, which are caught up exactly;
  - a re-anchor at 4,097 frames and at 2^40 frames, which is deterministic, finite and near silence at first.
- The suite is back at 100 % for lines and functions.

### Fixed (2026-12-01 — The noise worklet bounds its catch-up after missed frames)

- **The gap.** `public/noise-worklet.js` caught up every missed sample frame inside one audio callback. After a late start or a long stall, that meant every sample of the gap: an hour at 48 kHz is 172.8 million iterations on the audio thread.
- **The rule.** A gap of up to 4,096 frames (about 85 ms at 48 kHz, which covers ordinary missed render quanta) is still caught up sample by sample, so the output stays bit-exact. A longer gap re-anchors at once:
  - the generator state becomes a pure function of the seed and the frame, so the same jump gives the same samples;
  - the colour filters restart from rest;
  - the amplitude rises from silence over the usual 12 ms ramp, so the restart makes no click.
- **Tests.** The shipped processor runs in a VM and the tests check:
  - bit-exact catch-up of 32 missed quanta in all five colours;
  - the 4,096/4,097-frame boundary;
  - a deterministic, bounded re-anchor after a 2^40-frame gap;
  - the silent restart.

### Fixed (2026-12-01 — No background is offered or played before it is approved for listening)

- **The gap.** `/plans`, `/session` and `/studio` offered the seven procedural background textures (`1.0.0`, `1.1.0`) as selectable. These textures were judged unsuitable for listening and were never meant to reach a listener.
- **The rule.** `src/lib/ambient/listening-approval.ts` lists the exact source versions approved for listening. The list is empty until a recorded source version is accepted.
  - The pinned catalogue lists every unapproved version as withdrawn.
  - A server lifecycle refresh can withdraw a version but never re-activate one the application withdraws.
- **Every path is gated.** The session player refuses an unapproved background from the plan itself and from every later change, reports "This background is not available for listening.", and the carrier plays on. That covers saved plans, the studio preview and the controls.
- **The controls.** With nothing approved they say so instead of listing disabled textures. A saved background that is no longer available is cleared, with the existing notice.
- **Tests.**
  - Unit tests check the empty approval list, the catalogue, the refresh that cannot re-activate a version, the player refusing at both entries, an approved bed taken down by an unapproved change, and the controls without a choice.
  - A real-browser test checks that a session with an unapproved background plays without requesting the ambient worklet.
  - The existing bed tests approve their fixture source explicitly.

### Added (2026-11-26 — Dual Presentation Lens and shared EvidencePill disclosure)

- Extracted `EvidencePill` from `LearnView.tsx` as the single shared seven-class epistemic badge pinned against `config/evidence-contract.json` (`astronomy`, `mathematics`, `established_science`, `history`, `contested_research`, `cultural_tradition`, `esoteric_tradition`) and wired `DualLensToggle` (`Contemplative` / `Instrumentation`, with quiet sync-pending notice if offline) and truthful live/unmeasured instrumentation readouts across `/session`, `/plans`, and `/closedloop` without disturbing active audio sessions.
- Persisted `presentation_lens` via `/api/v1/i18n/profiles` (hydrated on sign-in by `Providers.tsx`) and registered `fluctara_presentation_lens` in `privacy-controls.ts` and `auth.tsx` so local browser cache is wiped cleanly on sign-out while the account preference remains stored server-side.
- Advanced `config/web-baseline.json` `javascriptBytes` budget by one 64 KiB step (`1,966,080 -> 2,031,616 B`; `totalBytes`, CSS, and HTML ceilings unchanged) for `EvidencePill`, `DualLensToggle`, and the reactive lens store.

### Security (2026-11-26 — WebAssembly and worklet modules are verified before they run)

- **The gap.** The closed-loop WebAssembly and the five AudioWorklet modules ran without an integrity check: a
  tampered, stale or partly deployed module on the same origin would have been compiled or registered.
- **The manifest.** Each build now writes `/module-integrity.json` (`scripts/write-module-integrity.mjs`).
  - It runs after the worklets are compacted, so the digests are those of the bytes served.
  - It names the SHA-256 of `fluctara_wasm_bg.wasm` and every worklet, under schema `fluctara.module-integrity.v1`.
  - Its build identifier changes with any module.
  - `pnpm dev` writes the same file from `public/`; that copy is not committed.
- **The check.** Before `WebAssembly.compile` or `audioWorklet.addModule`, `src/lib/module-integrity.ts` fetches the
  module and compares its WebCrypto digest with the manifest.
  - A missing, unreadable, unlisted, stale or altered module is refused with a message a listener can act on. Nothing
    falls back.
  - The WebAssembly is compiled from exactly the verified bytes.
  - A worklet is registered by URL, because the Content-Security-Policy (`script-src 'self'`) does not allow
    registering verified bytes from a `blob:` URL.
- **Not yet covered:** signing the manifest and publishing it to a transparency log await the key-custody decision.
- **Tests:**
  - unit tests on real WebCrypto digests and the real WebAssembly (an unmodified build compiles; a byte-flipped module
    is refused before `WebAssembly.compile`; another build's manifest or schema is refused);
  - a wiring test in every loader;
  - a real-Chromium test against the static export: an altered worklet is refused, and it starts once the bytes
    match.

### Fixed (2026-11-26 — Reduced motion stops motion, not touch)

- `prefers-reduced-motion` and the app's reduce-motion flag silenced the tactile stem (`src/lib/tactile-stem.ts`) and the breathing pacer's vibration cues (`src/lib/haptic-bridge.ts`). People who turn animation off, often for photosensitivity or migraine, lost the non-visual channel.
- Visual motion, tactile output and vibration cues are now three separate accessibility axes. `AccessibilityPreferences` gains `tactileOutput` and `hapticCues`, applied to the document as `data-tactile-output` and `data-haptic-cues`. Reduced motion governs only the visual axis.
- The tactile stem mutes for its own axis (new mute reason `tactile_off`, which replaces `reduced_motion`), for a hidden page, or with no rhythm. Breathing cues are sent only while `isHapticCuesAllowed`.
- A stored preference record from before the axes existed keeps its effect: reduced motion on means both axes off, otherwise both on. Explicit choices are kept. Nobody's tactile or vibration behaviour changes silently.
- The language and accessibility page shows the three axes. The two new ones are stored on this device; the account profile has no field for them. When a signed-in page refreshes the profile, it takes reduced motion, contrast, font and scale from the account and keeps this device's tactile and vibration choices (`accessibilityPreferencesFromProfile` now requires them).

### Changed

- **WebAssembly provenance manifest:** refreshed `config/wasm-provenance.json` input fingerprint (`fluctara-rs/Cargo.toml` member list) with byte-identical shipped `public/fluctara_wasm_bg.wasm`.

- 2026-11-26: Updated `public/fluctara_wasm_bg.wasm` and `config/wasm-provenance.json` from the reproducible `rustc 1.98.1` WebAssembly build exporting `WasmSleepCueGate` and the worklet sleep-gate configuration/IMU hooks (`closedloop_worklet_configure_sleep_gate_from_staging`, `closedloop_worklet_disable_sleep_gate`, `closedloop_worklet_observe_sleep_imu`).
- 2026-11-26: Updated `public/fluctara_wasm_bg.wasm` and `config/wasm-provenance.json` from the reproducible `rustc 1.98.1` WebAssembly build after extracting the `#![no_std]` allocation-free real-time DSP core (`fluctara-dsp-core`).

- 2026-11-22: the five CI jobs that ran on `ubuntu-latest` run on `ubuntu-26.04`, the image `ubuntu-latest` resolves
  to today (20261116.202.1), so a later move of `ubuntu-latest` cannot change them silently; the unit-coverage and
  build-and-browser jobs stay on `ubuntu-24.04`.

### Fixed

- 2026-11-26: Updated `/theta-gamma` (`src/app/theta-gamma/page.tsx`) and `PACResult` (`src/lib/api.ts`) to display the Tort et al. (2010) 18-bin KL-divergence Modulation Index on its true `[0, 1]` scale (4 significant digits) alongside optional Canolty `raw_mvl`, replacing the legacy `coupling_strength * 100 %` readout and recalibrating colour bands against analytic demo depths and the 4 s finite-sample noise floor (`>= 0.005` emerald, `>= 0.0025` amber, `< 0.0025` near noise floor).

- 2026-11-25: Added `config/wasm-provenance.json` (the backend's provenance record for the served engine) and
  `src/lib/wasm-provenance.test.ts`, which fails when `public/fluctara_wasm_bg.wasm` is not the binary the backend
  recorded.
- 2026-11-25: Rebuilt `public/fluctara_wasm_bg.wasm` and updated `public/closedloop-worklet.js` and `src/lib/closedloop-worklet-engine.ts` so `ThetaGammaPac` and `RsaBaroreflex` resolve Kuramoto oscillators by declared `node_roles` metadata (`theta` / `respiratory`) instead of fixed array indices, refuse modes whose required role is absent (`missing_oscillator_role`, code `5`, and `mode_refused` / `onModeRefused` callback), and centre RSA cardiac IBI deviations around the measured 60-beat RR baseline (gated by ±25% successive beat-to-beat artefact editing so large-amplitude 0.1 Hz RSA passes unclipped) instead of a hardcoded `1000 ms` constant.
- 2026-11-25: Added whole-frame ITU-R BT.1702-3 spatial-pattern photosensitivity screening
  (`src/lib/cymatics/spatial-pattern.ts`: `screenSpatialPatternFrame` and `screenRgbaFrameSpatialPattern`) scanning
  every horizontal row and vertical column across the whole frame together with sixteen centred diametric traverses
  and three centred concentric azimuthal rings (3-tap transverse median and 5-tap longitudinal binomial anti-aliasing,
  with nematic coherence and radial-spoke alignment rejecting closed-ring double counting of parallel gratings while
  still catching radial pinwheels). Contrast is measured absolutely per traverse (`>= 0.10` bar difference with dark
  bar `< 0.80` per ITU-R BT.1702-3 Annex 1, Guideline 1 and informative Attachment 1) so bright overlays cannot mask
  a grating, and `litFraction` reports the contrast-binarised lit-bar pixel fraction rather than mean luminance.
  Pending an explicit owner policy decision between single-cycle whole-frame spatial-frequency enforcement and a
  sustained-grating rule, `MINIMUM_PROVOCATIVE_CYCLES` currently requires five contiguous in-band cycles. Pinned in
  exact numerical parity with Python `fluctara.visualization.photosensitivity.screen_frame` across 18 shared fixtures
  (`tests/fixtures/photosensitivity_spatial_vectors.json`); wired into real-Chromium WebGL2 quadrature browser checks.
- 2026-11-25: `assessAudioRouteLatency` (`src/lib/closedloop-worklet-engine.ts`) previously mapped missing, non-finite, or zero `AudioContext.outputLatency` / `baseLatency` readings to `0`, admitting unmeasured routes (Safari, Firefox, or unmeasured wireless sinks) to Tier-1 sub-cycle stimulation. Unmeasured routes and uncalibrated manual latency overrides now fail closed with `route_latency_unmeasured` (`RouteRefusalCode::RouteLatencyUnmeasured = 4` in the rebuilt `public/fluctara_wasm_bg.wasm`) unless a calibrated `< 40 ms` acoustic loopback receipt (`calibratedLoopbackUnder40Ms: true`) is supplied.
- 2026-11-25: `public/closedloop-worklet.js` now reads the SPSC `SharedArrayBuffer` ring overflow counter (`header[2]`) on every drain; any positive dropped-slot delta drives the Rust `ClosedLoopTrustGate` to latched `Off` via `closedloop_worklet_report_ring_overflow` (passing `nowMs` for silence staleness enforcement on zero deltas) and emits a `trust_fault` (`ring_overflow`) notice surfaced on `/closedloop` until an explicit trust-gate reset.
- 2026-11-25: `/breathe` (`src/app/breathe/page.tsx`, `src/lib/breath-phases.ts`) now paces a pattern's second,
  topping-up inhale (`inhale2`, cyclic sighing) before the exhale instead of skipping it: the first inhale fills the
  circle to 80% and "Breathe in again" tops it up. The pattern card lists the second inhale and shows the pattern's
  published source; a pattern whose source gives no seconds says they are the app's default pace.
- 2026-11-24: `/scpn` (`src/app/scpn/page.tsx`) now starts in the `busy` state and clears `busy` inside `initUpde`'s
  epoch-guarded `finally` block so the solver mode buttons remain disabled while the initial `/scpn/init` request is
  in flight, preventing a concurrent `/scpn/compile` from racing ahead of initial UPDE bridge setup on the server.
- 2026-11-24: `/evs` (`src/app/evs/page.tsx`) now tracks in-flight `api.evsDemoStop()` calls with a `stopping` state
  that disables the primary action button (`Stopping…`) and target-frequency band controls until the stop settles or
  the account changes, preventing a new `/demo/start` from overlapping a pending `/demo/stop`.
- 2026-11-23: `/cosmos` (`src/app/cosmos/page.tsx`) now guards `loadOverview`, `cosmicBodies`, and
  `cosmicProvenanceRecords` async effects with per-effect cancellation cleanup flags, binds `selectedProvenance` to
  `{ body, records }` so body switches clear prior citations immediately without misattribution, clears `error`
  explicitly on Retry instead of inside deferred `loadOverview`, and adds JSDoc to `CosmosPage`.
- 2026-11-23: `/scpn` (`src/app/scpn/page.tsx`) now isolates compiled Kuramoto calibration passports, anchors, and
  phase trajectories per account via `<ScpnContent key={user.id} />`, guards `initUpde`, `runBusyUpde`,
  `compileKuramoto`, and `step` with a monotonic `opEpochRef` and unmount cleanup so stale solver settlements cannot
  overwrite active state, clobber `busy`, or flash late errors, and formats non-Error rejections safely via
  `errorMessage`.
- 2026-11-23: `/onboarding` (`src/app/onboarding/page.tsx`) and `src/lib/onboarding.ts` now scope calibration drafts
  per account (`fluctara_onboarding_draft_v1:<userId>`), purge any legacy unscoped draft key on first load, clear all
  account-scoped drafts during privacy browser-data clearing (`src/lib/privacy-controls.ts`), isolate sovereignty
  profile baselines, receipts, revisions and errors per account via `<OnboardingContent key={user.id} />`, continue
  user-requested `deletePrivacyFields` and post-save draft clearing / motion preference updates across plain unmounts
  while stopping only on account switches, guard empty `body_and_sensory_profile.revisions` arrays against runtime
  `TypeError`, and add JSDoc to `OnboardingPage`.
- 2026-11-23: `/evs` (`src/app/evs/page.tsx`) now isolates session state per account via `<EVSContent key={user.id} />`,
  disables start while `api.evsDemoStart()` is in flight, guards `start()`, `tick()`, and `stop()` with a monotonic
  `runEpochRef` advanced in `teardown()` so late `evsDemoStart`/`evsDemoStep`/`evsDemoStop` settlements cannot leak
  intervals or overwrite active sessions, clears transient errors on successful ticks, and adds JSDoc to `EVSPage`.
- 2026-11-23: `/biometrics` (`src/app/biometrics/page.tsx`) now guards synthetic simulation ticks with a monotonic
  `runEpochRef` advanced on `start()`, `stop()` and unmount so late in-flight `api.bioDemoStep()` resolutions or
  rejections cannot mutate metrics, clear the next run's `restart` flag, block subsequent ticks via `busyRef`, or
  flash stale errors after stopping; successful ticks now clear prior transient error banners.
- 2026-11-23: `/gamma` (`src/app/gamma/page.tsx`) now isolates state per account via `<GammaContent key={user.id} />`,
  guards `Promise.all([api.genusProtocol(), api.genusTests()])` with a monotonic `loadEpochRef` and unmount cleanup
  so late resolutions or rejections from a previous account are discarded, clears stale errors on fresh load success,
  and adds JSDoc to `GammaPage`.
- 2026-11-23: `/generator` (`src/app/generator/page.tsx`) now isolates workspace state per account via a user-keyed
  `<GeneratorContent key={user.id} />` boundary and guards `protocolGoals()` and `generateBlueprint()` with monotonic
  request epochs and unmount cleanup so account switches clear prior blueprints, selections and errors immediately
  and discard late in-flight responses or rejections; adds JSDoc to `GeneratorPage`.
- 2026-11-23: the `/membership` page guards `load()` and `refresh()` with monotonic request epochs plus
  unmount cleanup and guards post-unmount `upgrade()`/`cancel()` error and busy updates so slower superseded
  catalogue or subscription fetches after clicking Retry cannot overwrite active subscription state or surface
  stale billing errors.
- 2026-11-23: the `/language` page isolates per-account state via a user-keyed content component, guards
  `getPreferenceProfile()` with a monotonic epoch so slower initial profile loads never overwrite local edits,
  guards `i18nLanguages()` and `setPreferenceProfile()` against stale post-unmount/account-switch completions,
  and persists `fluctara_language` only after the server save succeeds.
- 2026-11-23: the `/spaceweather` page guards `load()` with a monotonic request epoch plus effect cleanup and clears
  stale error state on fresh successful loads so slower in-flight responses or rejections from an earlier request
  cannot overwrite live NOAA SWPC measurements or leave a stale error banner on screen.
- 2026-11-23: the `/experiments` page clears any open study workspace, prior study list, prerequisites, and error
  state when switching accounts, keys `StudyWorkspace` and `StudyBuilder` per user, and guards `load()` with a
  monotonic request epoch plus effect cleanup so slower in-flight responses or failures from a previous account or
  earlier load cannot overwrite the active account's Experiment Studio view.
- 2026-11-23: guard `/sound-presets` (`/profiles`) preset listing, save/delete refreshes, and audio preview
  generation with monotonic account, list, and preview epochs so slower initial loads cannot overwrite newly
  saved presets and account-switched or unmounted previews cannot surface stale progress updates or abort errors.
- 2026-11-23: guard `/devices` status polling, catalogue loading, connect/disconnect mutations, and discovered
  physical device capability queries with monotonic account/status epochs so slow in-flight polls cannot resurrect
  a disconnected device and stale previous-account responses or errors are discarded on account switch.
- 2026-11-23: guard `/rewards` initial loads and leaderboard join/leave refreshes with monotonic request epochs
  so slower previous-account responses, follow-up board fetches, or rejections cannot overwrite the active
  account's progress, participation status, or error banner.
- 2026-11-23: guard `/mood` refreshes and mood check-in writes with a monotonic `refreshEpochRef`
  counter and effect cleanup so slower pre-log refreshes, late rejections, or in-flight writes
  after an account switch/unmount cannot overwrite newly logged mood entries.
- 2026-11-23: guard `/schedule` initial load, preference edits, save/erase actions, and week
  navigation with a monotonic `weekEpochRef` counter and effect cleanup so rapid Next/Previous
  week switches, preference edits, or unmounts discard stale week responses and errors.
- 2026-11-23: guard `/tracker` observation-type loads and trend refreshes with monotonic
  `typesEpochRef` and `refreshEpochRef` counters, `selectedRef`, and effect cleanup so switching
  measures, saving/deleting entries, or switching accounts cannot overwrite newer trend state or
  surface stale errors.
- 2026-11-23: guard `/sessions-history` list loads and replay telemetry fetches with monotonic
  `loadEpochRef` and `replayEpochRef` counters, `selectedRef`, and unmount cleanup so rapid
  replay switches, deleting a session with an in-flight recording fetch, or account changes cannot
  overwrite newer replay state or resurface stale errors.
- 2026-11-23: guard `/analytics` dashboard range reloads and chart metric fetches with monotonic
  `loadEpochRef` and `chartEpochRef` counters plus effect cleanup so stale responses or errors from
  superseded range switches, chart switches, account changes, or unmounts cannot overwrite newer
  analytics state, and preserve a newer chart selection when an earlier range reload finishes afterwards.
- 2026-11-23: isolate `/privacy` sovereignty records, consent choices, and typed erasure confirmation per
  account via `<PrivacyContent key={user.id} />`, guard UI state and export downloads against stale async
  settlements on unmount, and still complete `clearAllBrowserData()` and `rememberIncompleteCleanup()` once
  sign-out or account erasure succeeds even if logout unmounts the page first.
- 2026-11-23: isolate `/cosmos/lab` private explorations, unsaved drafts, revision editor, and delete
  dialog per account via `<CosmicLabContent key={user.id} />`, guard submit/remove/download against
  post-unmount state writes and cross-account ZIP saves, and reset the active revision editor when the
  edited exploration is deleted.
- 2026-11-23: isolate `/security` live TOTP setup secrets, one-time recovery codes, and passkey UI state
  per account via `<SecurityContent key={user.id} />`, drop setup secrets on enable confirmation and
  recovery codes on dismissal, and guard all async MFA and sign-out-all flows against post-unmount state
  writes or stale redirects.
- 2026-11-23: load `/therapy` crisis contacts independently from the exercise library with separate crisis and
  library error states so emergency helplines (and any crisis-contact load failure) remain visible even if
  exercises or assessments also fail, and guard both requests with a monotonic load epoch and effect cleanup
  so stale previous-account responses or errors are discarded.

- 2026-11-22: the `/closedloop` page shows a notice with a link to the privacy page when the socket refuses a paired
  sensor's readings for the missing biometric choice (the refusal frame has no message, so nothing was shown before);
  the notice clears when a reading is taken, the sensor is unplugged or a session starts. `socketRefusedForChoice` in
  `src/lib/privacy-choice.ts` recognises that frame.
- 2026-11-22: the `/closedloop` page's simulated source runs on the server's demonstration loop: without a
  paired sensor the socket starts with `demo: true` and each tick sends only the coherence setting and the step
  (`demo_ingest`); the server makes the R-R interval and the EEG frame and names the interval in its answer. Pairing
  a sensor switches the connection to the account's own loop. `simulateEegFrame` moved to the server.
- 2026-11-22: the `/theta-gamma` page measures a coupled signal the server makes
  (`POST /api/v1/protocols/theta-gamma/demo/pac`); it sends only the frequencies and the coupling drive, not a
  synthetic signal through the route for real readings. `src/lib/pac-signal.ts` moved to the server with its parity
  test, and the reading call is gone.
- 2026-11-22: the `/evs` dashboard's demonstration runs on the server (`/api/v1/evs/demo/start`, `/demo/step`,
  `/demo/stop`): it sends only the target, the chosen frequency and the step, and the server makes the synthetic
  baseline and EEG. It no longer resets or feeds the account's own EVS scorer. The browser generator
  (`src/lib/evs-signal.ts`) moved to the server with its parity test, and its eight client calls are gone.
- 2026-11-22: the `/biometrics` simulation lab sends only its generator settings (coherence, step, brain
  frequency); the server makes the synthetic R-R interval and EEG window (`POST /api/v1/biometrics/demo/step`), so no
  synthetic values travel through the routes for real readings any more. The five client calls of those routes and
  the unused coherence call are gone.
- 2026-11-22: the server now refuses heart beats and ARSIS context values without the biometric choice. The resonance
  test on `/calibration` answers that refusal by stopping the run, keeping the strap connected and linking to Privacy
  and data, instead of showing a raw error; `/arsis` shows the same notice when supplied context is refused. The
  resonance hint and the "not recorded" message now name the biometric choice as a condition of the test itself.
- 2026-11-23: CI checks the app against backend `93d2731c`, the backend this release is deployed with (collective
  sessions stages 0–3, the host's responses, synchrony, adaptation, history and deletion).
- 2026-11-22: CI checks the app against backend `9488caa2`, the commit that carries the biometric refusal the new
  real-runtime tests expect.
- 2026-11-22: a downloaded render is again the response's own blob, now marked with the carrier its headers
  name, instead of a copy (the copy doubled the audio in memory and, in the test environment, lost the bytes); the
  browser harness serves `level-targeting` and `audio-interruption`.
- 2026-11-22: CI checks the app against backend `6f22ae3f` instead of `274a0052`; the older backend refused the
  experience bundle's claim classification. The modules the native fixtures render through are unchanged between the
  two revisions.
- On `/plans`, the active and upcoming scene display now reads from the alpha-tuned plan when passport alpha tuning is
  enabled, matching the frequencies being played.
- `package.json` declared no Node.js version although CI runs Node 24; it now declares `engines.node`
  `>=24`.
- `deploy.sh` wrote each release's `DEPLOYED_SHA` but its post-activation checks never read it back, so a
  live origin still serving an earlier or cached release passed verification. It now requires the live
  `/DEPLOYED_SHA` to name the commit just released and otherwise restores the previous release. Its verify-and-
  restore branch had no test; `pnpm test:deploy-source` now runs the whole deployment against a disposable host (ssh,
  rsync and a Caddy-like origin as local stand-ins) for both outcomes, and both new cases fail against the previous
  script.
- The real audio, learn-readings and visual-dose browser suites ran only by hand against a sibling `../FLUCTARA`
  checkout, and two of them had broken unnoticed: learn-real expected an export built beforehand against its
  loopback API, and visual-real's screening step matched the ambient background's "Remember background on this
  device" box as well as the screening box. Their configurations now read `FLUCTARA_E2E_BACKEND_ROOT`, learn-real
  builds its own export, visual-real names the screening checkbox, and CI runs all three on push against the backend
  commit it pins, last in the product validation job because each rebuilds the export (9, 6 and 4 journeys pass).
- The noise worklet's first-quantum digests for the five colours were constants in
  `tests/studio-export-worklet-clock.node-test.mjs`, so a change in the backend noise stream did not fail app CI. They
  now live in `tests/ambient/noise-digests.json`, which `tests/ambient/build-fixtures.py --noise-digests` renders from
  the backend's Python stream (unchanged values at the backend commit CI pins) and `pnpm ambient:fixtures` checks; the
  worklet test reads the file, and a changed digest fails both.
- The vagal golden samples (`src/lib/fixtures/vagal-rhythm-golden.json`), against which the vagal worklet is tested,
  named a generator under the ignored `docs/internal/` that no longer existed, so nothing could reproduce them or
  notice a change in the backend renderer. The generator is now `tests/ambient/build-fixtures.py --vagal-golden`
  (the backend's `vagal_rhythm` and `deliver`, gate applied), which reproduces all 72 cases byte for byte at the
  backend commit CI pins, and `pnpm ambient:fixtures` checks the file with the ambient fixtures; a changed sample
  fails it. The fixture's samples are unchanged; it now names the tracked generator instead of a backend commit.
- Nothing showed that the lint and type-check gates refuse anything: a configuration that silently disabled a rule
  or the strict compiler would still pass. `pnpm tools:calibration:test` (static analysis job and preflight) lints
  an explicit `any` with the repository's ESLint configuration and requires `@typescript-eslint/no-explicit-any`,
  and type-checks a wrong-type assignment with `tsconfig.json`'s options and requires `strict` and error TS2322;
  the same code written correctly must pass both.
- `pnpm docs:check`, the changed-signature documentation gate, read `src/` only, so a changed exported function in
  `scripts/` (the build, CI and release tooling) needed no JSDoc. It now reads `src/` and `scripts/` in TypeScript
  and JavaScript modules, and an undocumented export added to `scripts/` fails it. The 11 exported script functions
  that had no JSDoc (service-worker finalisation, live-header verification, the web baseline gate) are documented,
  and the documentation ceiling is recalibrated to the measured 2,364 undocumented items (it allowed 2,425; no
  file's ceiling rose).
- The real-browser accessibility journeys (`tests/e2e/accessibility.spec.ts`) measured target size, accent contrast
  and reflow but never showed that a measurement catches a violation. Each measurement is now one function used by
  its check and by a negative control on the same page: a "Sign out" button shrunk to 20 px is reported as an
  undersized target, accent text set to nearly its background's colour is reported in all four palettes, and a
  1000 px element at 320 px width is reported as page overflow. All 18 journeys pass on desktop and mobile Chromium.
- The ambient and vagal worklets (`public/ambient-worklet.js`, `public/vagal-worklet.js`) ran under unit tests, but
  no suite measured their coverage: the main suite measures `src` only, and the vagal tests ran the source under a
  relative file name that coverage cannot attribute. `pnpm test:cov:worklets`, part of `pnpm test:cov`, now holds
  both at 100 % of lines, branches and functions. The one path no test reached, a processor refusing an arm whose
  frame has already passed, is tested through the controller, which re-buffers and arms again. The vagal processor
  no longer checks inside its render loop that the first output channel exists; the loop runs only when it does.
- `pnpm test:tonal-clock` measured the tonal and noise worklets without a floor, so it passed at any coverage. It
  now fails below 99 % of lines, 84 % of branches or 100 % of functions; CI run 44680060993 measured 224 of 225
  lines, 73 of 86 branches and 13 of 13 functions. Node's test runner reads these thresholds as whole percentages
  (it accepts 84.88 % against 84.9), so the floors are the measured totals rounded down to a whole percent. The
  uncovered branches are defaults for options no caller sends.
- The Studio export browser runtime no longer keeps its own copies of the backend's checks. It asks the backend's
  real-browser harness (`tests/e2e/serve_audio_runtime.py probe`) for the native-stream and host-tool preflight,
  with the audiovisual tools it enables, and for the scratch storage the production durability rule accepts; the
  copied mount-table parser, device-number decoding and preflight snippet are gone (the snippet had already drifted:
  it always required `ffprobe`). CI checks out backend `274a0052`, the first commit with that probe.
- `pnpm preflight` now runs every CI gate a checkout can run. It lacked the suite runner and robots policy
  calibrations and the REUSE and Python dependency audits that CI ran, and the live header verifier's calibration
  (`pnpm web:headers:test`) ran nowhere; it now runs in the static analysis CI job and in preflight. The two Python
  gates run through `pnpm reuse:lint` and `pnpm audit:python` in both places, and the documented security job command
  is corrected to what CI runs. The real learn-readings browser suite gets its script, `pnpm test:e2e:learn-real`.
- The optional ambient background's "Remember on this device" box is now a 44 px target, and its controls (window
  buttons, texture selector, preview button, level row and the remember note) wrap on narrow screens and enlarged
  text instead of widening the page.
- The optional ambient background could show "Background preview could not load." for a preview that had already
  ended normally, when its bed reported once more after the 8 s limit or Stop; stopping a preview now makes such late
  reports stale. The functional-carrier and ambient modules are held at 100 % coverage by `test:cov:functional-audio`,
  which is part of `test:cov`.
- Calibrated visual-dose execution samples compiled segments at display frame centres on the vsync grid, re-aligns
  audio-clock drift only by whole cycles at cycle boundaries with Schmitt hysteresis, quantises audiovisual phase
  offsets to integer frame slots (`360° / framesPerCycle`), and disables the phase slider while output is running so
  per-cycle ON-frame counts remain invariant under timestamp jitter and clock drift.
- Cymatics local audio following forwards a callable `AudioClockReader` reference from `AudioPlayer` to
  `QuadratureFieldCanvas` instead of invoking the reader as a React state updater at mount.
- The single-neuron model view (`/neuron-model`) accepts the backend's new `plv_status: insufficient_cycles` for a run
  or grid point shorter than one full input cycle and says so ("Unavailable: less than one full input cycle", Slovak
  "Nedostupné: menej než jeden celý cyklus vstupu") instead of showing a phase-locking value; such points are left out
  of the grid chart and their table cell names the reason. The response parser checks every point's status and
  refuses a non-zero PLV marked unavailable.

### Security

- 2026-11-22: a `secret-scan` CI job scans the whole history with gitleaks v8.30.1 (installed from a pinned revision)
  on every push (`pnpm secret-scan`, rules in `.gitleaks.toml`: the defaults, with only the generic high-entropy
  heuristic muted in `tests/` and `*.test.*` files), and `pnpm secret-scan:control` proves on each run that planted
  tokens inside and outside the test paths and a planted key under `src/` still fail it. Hosted secret scanning runs
  only while the repository is public.
- The security job installed `pip-audit==2.10.1` by version alone, so the auditor's own dependency tree (29 packages,
  pip among them) was resolved from PyPI at run time. It now installs from `requirements-ci-audit.txt`
  (`uv pip compile … --generate-hashes`) with `--require-hashes`, and `pnpm audit:python` audits that lock beside the
  licence lock. CONTRIBUTING names the same install for preflight.
