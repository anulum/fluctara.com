<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Real native audio browser suite guide
-->

# Real audio browser tests

Run `pnpm test:e2e:audio-real` from this frontend checkout. Install its pinned
dependencies and Playwright Chromium first. The sibling `../FLUCTARA` checkout
must contain a working `.venv` with the backend, Uvicorn and the compiled native
audio extension installed. Ports 8767 and 3101 must be free.

The configuration starts `../FLUCTARA/tests/e2e/serve_audio_runtime.py`, builds
the frontend and serves its static export. It refuses to reuse existing servers.
The browser forwards the application's first-party hostnames to these loopback
servers; requests to other hosts are aborted. Scenarios start at least 31 seconds
apart because the loopback runner shares the unchanged 30-audio-request/minute
IP budget. Login, account lookup, generation,
encrypted result storage and retrieval execute their real production code.

The API fixture uses temporary databases, random synthetic authentication and
encryption keys, synthetic accounts and a sink mail transport. Payment-provider
credentials and membership grants are removed from its environment. Its generated
`output/audio-real-state.json` is a private, temporary login fixture, removed on
graceful shutdown. Never publish this file. After an interrupted fixture process,
confirm its process has stopped before removing a leftover state file and retrying.

- `audio-generation.real.spec.ts` loses an already-completed response, reloads
  Chromium and checks that replay retains its request ID, operation ID and WAV hash
  without consuming another generation unit. A second scenario signs out, renders
  identical settings under a different account, then signs back in and recovers the
  first account's original request and bytes without consuming another unit. The
  unresolved tab identity must survive the second account's successful render.
- `audio-resources.real.spec.ts` compares the original browser download with the
  recovered server result and checks remaining capacity.
- `AudioResources.real.spec.ts` interrupts the allowance request, verifies that
  owned results remain accessible and exercises manual refresh. A separate synthetic
  recovery account has a real pre-dispatch ledger reservation; its browser action
  resolves that reservation, restores capacity and verifies persistence after reload.
  It also restores the interrupted tab identity, checks that the first Generate
  confirms release without charging, and requires a second explicit click to render
  under a new identity. Backend process tests separately qualify recovery following
  actual worker death.
- `audio-queue.real.spec.ts` keeps a render genuinely queued: the API fixture holds
  its real exclusive render guard while `output/audio-real-state-queue-hold` exists
  and creates `output/audio-real-state-queue-held` once the kernel lock is held.
  With one render worker and a two-second response wait, the browser shows the
  queued state, reloads, resubmits identical settings with the same request ID and
  reconnects to the same operation. Deleting the control file lets the server's own
  dispatcher render it once; the page then offers the WAV and capacity shows one
  consumed unit. The control files are removed on fixture shutdown and hold no
  credentials.
- `protocol-audio.real.spec.ts` first plays the shipped `vagal-worklet.js` in an
  unrouted Chromium context from the loopback export origin and checks a 440 Hz left
  ear and a 441 Hz right ear. Chromium does not pass AudioWorklet module requests
  through Playwright routing, so the signed-in pages under the routed first-party
  hostnames cannot load a worklet; the player's live controls are covered by the
  component tests. Signed in as the `protocols` fixture account, it then sets a
  440 Hz carrier with binaural delivery on `/vagus`, renders one minute through `/api/v1/protocols/vagus/generate`, downloads the
  WAV and checks that the left ear is 440 Hz and the right ear 441 Hz. On
  `/protocol-audio` it checks the gamma contraindications served by the API, that a
  tinnitus notch reaching 0 Hz is refused in the browser without a request, and that a
  one-minute HRV pacer render is identical in both channels, sits near 400 Hz at the
  middle of a breath and consumes one unit.

The ordinary browser suite excludes `*.real.spec.ts`; this command runs the
cross-repository native tests explicitly. Studio export browser suites
(`pnpm test:cov:studio-exports` and `pnpm test:e2e:studio-exports-real`) additionally
require `ffmpeg`, `ffprobe`, `timeout`, `prlimit`, `fluctara_engine` built with
`maturin develop --release --locked -m fluctara-rs/crates/fluctara-python/Cargo.toml`,
and either `TMPDIR` or the checkout's git-ignored `output/` on a persistent non-root
filesystem (`ext2`/`ext3`/`ext4`, `xfs`, `btrfs`, `f2fs` or `zfs`). These tests use
synthetic digital audio,
not human measurements or clinical qualification. They do not establish payment
provider readiness or production deployment status.
