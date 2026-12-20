<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Native documentation contract
-->

# Native documentation contract

Public TypeScript contracts live beside their implementation as JSDoc. Broader
context stays in the [frontend README](../README.md), the backend architecture,
and production-path examples such as
[`src/app/profiles/page.test.tsx`](https://github.com/anulum/fluctara.com/blob/main/src/app/profiles/page.test.tsx). Native docs
link to those sources instead of duplicating architecture or product claims.

Run the diff-aware gate against a base commit:

```bash
pnpm docs:check --base <commit>
```

The gate checks added or materially changed exported signatures in `src/` and
`scripts/` (TypeScript and JavaScript modules) and requires an adjacent JSDoc
block. The worklets in `public/` export nothing; their documentation is held by
the per-file ceiling of `pnpm docs:audit`. Its built-in negative control deliberately
passes an undocumented export to the checker and fails if that fixture is not
rejected. `scripts/check-native-docs.test.mjs` independently exercises the same
positive, negative, and private-symbol boundaries.

Run `pnpm docs:audit` before lowering any per-file ceilings with
`pnpm docs:audit --update`. Both commands inspect the original worklets
in `public/` and skip the generated copies in `public/worklets-dev/`.
The development build replaces that directory. Keep new source modules
outside it so the audit checks them even before you stage them in Git.

Useful documentation states input/output shapes, units, errors, state mutation,
browser/platform behaviour, compatibility, and safety/scientific limits where
relevant. It describes implemented behaviour; it cannot strengthen evidence or
marketing claims.

The native gate checks API documentation beside the implementation.
The separate `pnpm docs:build` command renders the public guides for local and CI review.
Publication requires a reviewed release workflow.

## Calibration-first onboarding boundary

The onboarding route is progressive and optional. Its interrupted draft stays
in first-party browser storage and is included in functional-data cleanup. No
answer reaches the backend until the owner explicitly grants optional
personalisation and chooses **Save calibration**.

Saved comfort and accessibility answers are projected onto the existing
allowlisted, encrypted Body and Sensory Profile fields. Unknown and
prefer-not-to-answer remain value-free states; unsupported tactile output and
the current-device answer are not persisted. Goals select an immediate preset
from the value-free server catalogue but are also not stored because there is no
reviewed selectively revocable goal field. The returned profile revision digest
is the calibration receipt and the UI shows the exact before/after diff.
The completion state routes to existing correction/export controls and can
withdraw personalisation plus request exact-field deletion against the receipt
revision. This setup is not a hearing, vision, neurological, or medical test.

## Delivery explanation boundary

The compiled-session experience keeps three states separate: what the owner
requested, what the server compiled, and what the browser/server receipt
actually observed. `DeliveryExplanation` consumes identity/version references,
the compiler explanation, the delivery receipt, and any owner-scoped evidence
graph linked to that receipt. A missing receipt or graph is rendered as missing
evidence; it is never upgraded into confirmed delivery or an outcome.

The default view shows status, categorical sensor confidence, route changes,
safety interventions, and correction/withdrawal counts. Raw profile and context
field values are not rendered. The explicit JSON export retains version and
digest lineage, receipt checkpoints, and evidence summaries while omitting raw
profile/context values, evidence-object metadata, and the graph subject
pseudonym. Both the screen and export state that delivery evidence cannot infer
an outcome or prove benefit.

## Session history and recovery boundary

`SessionHistoryPanel` presents encrypted server-retained originals separately
from reconstructions. A reconstruction rechecks current programme, profile,
context, capability, qualification, privacy, and receipt authorities; the UI
never treats it as physical replay and never starts playback automatically.

Comparisons are descriptive only and explicitly reject causal or efficacy
inference. User observations and corrections are append-only server revisions.
Network-failed observations may enter a device-local queue, but disappear from
that queue only after a durable `applied` or `replayed` acknowledgement. Delete
requires explicit confirmation, redacts history-owned encrypted content, and
states that source authorities and delivery receipts have separate retention
controls. Export includes active records, correction chains, value-free
tombstones, and the same scientific limitations.

## Consumer-output compatibility boundary

`observeConsumerOutput` inspects only facts the browser exposes for the active
route: enumeration/permission state, current `AudioContext` sample rate,
maximum channel count, and latency when available. Raw output device ids and
labels are used only to create a local SHA-256 route fingerprint and are never
sent to the backend. Broad headphones, speakers, Bluetooth, DAC, and future
device classes are optional user reports, not model-based inference.

`ConsumerOutputPanel` sends the observation to the authenticated, owner-scoped
profile service and renders the resulting `adapted`, `conservative`, or
`blocked` state. It retests on browser `devicechange`, clears stale profile
facts after a failed retest, and makes the server's reason codes and binaural
eligibility visible. Unknown, hidden, denied, unsupported, contradictory, and
disconnected routes remain conservative or blocked.

The validated profile is stored device-locally only until its server deadline.
The session screen locks render requests to that profile's sample rate and bit
depth; a disconnected profile blocks local playback. Missing, expired, or
malformed local state is removed and shown as a 44.1 kHz/16-bit conservative
fallback with a linkable retest instruction, never as detected compatibility.

Optional compatibility feedback requires a fresh explicit checkbox action. A
report is bound to the current build and profile revision, can record negative
or adverse outcomes, and can be corrected or deleted through optimistic,
idempotent API operations. This is software compatibility evidence only: the
browser cannot verify the physical transducer, amplifier, acoustic exposure,
or user volume, and the UI makes that limitation visible.
