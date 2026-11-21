<!-- SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Portable experience files -->

# Open and share portable Studio experiences

After a completed saved export, choose a private working file or a redacted
teaching file in the experience controls, and optionally declare an explicit
`exploratory` or `cultural` claim classification (`rights.json` omits the field
when left at the original v1 default so existing archives keep byte-exact
provenance). Private files retain project text and can attach existing source
or purchase metadata. Teaching replaces identifying project labels and excludes
these private companions. Review the choice before sharing the downloaded file;
downloaded copies cannot be recalled.

Open **Local experience workspace** from Studio, then select the ZIP. Its issuer
must already be independently trusted; connect once to retain this installation's
public verification keys. Verification reads the complete file, evaluates local
sensory-modulation and claim-policy rules (carrier and right-ear binaural
`carrier + beat` bounds, beat/pulse bounds, `[1, 60]` fps and audiovisual
scene-cut flash bounds, pre-clamp clipping bounds and refusal of unverified
clinical cure or treatment claims), unconditionally
verifies bundled `audio.wav` PCM samples directly against `receipt.json`'s
`canonical_pcm_sha256`, and starts no output or server save.
Inspect the original settings or timeline, claim stage, PCM receipt and source
explanation. Playback uses deliberate native audio/video controls; the poster
offers the static visual alternative. Only original synthesized media is
included. Companions are metadata, never paid-file copies or mixed audio inputs.
Offline opening cannot check later source revocation.
Keep the workspace page loaded before disconnecting; offline opening uses its
retained public keys and the locally selected file.

When connected and signed in, **Verify references and save as a new project**
checks current reference ownership and permission before creating an independent
Studio project. Keep the original file for its media, receipt and companion
context. An uncertain save retries the same identity. Closing or changing account
releases this workspace's media and pending actions. Existing project JSON import
remains available. These files add no hardware or background execution.

The API and independent file readers share the closed
`fluctara.experience-bundle.v1` format. Whole-file limit is 258 MiB. Unsupported
versions, altered or missing assets, untrusted issuers, expired reference
snapshots and changed original authority receive explicit refusal. New export
and save admission can be disabled while retained public keys keep existing
original files readable.
