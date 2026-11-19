<!-- SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Studio timeline user guide -->

# Studio timeline compositions

Open Audio Studio, choose Saved projects and New timeline.

[Signal inspection](signal-routing.md) shows actual native connections, selected
frame parameters and exact saved/playing revision relationships. It opens without
starting audio. Temporary preview mode and pan use the normal player command;
refused mono or pan edits retain the accepted route. Saving retains active
playback's frozen revision until you deliberately play a replacement.

New timeline is a separate saved composition. It uses binaural, isochronic, solfeggio or noise scenes in a contiguous carrier lane. Set the sample rate to 44100 or 48000 Hz. Durations, entry transitions and annotations use integer sample frames; changing the rate retains those frame counts. Every transition spans at least 20 ms and stays inside its scene. Move scene earlier/later, Duplicate scene, Remove scene, Mute scene and Solo scene are keyboard-accessible controls. Mute and solo silence output while preserving each scene’s duration and oscillator phase. Global annotations remain pinned to their frame when scenes move; fix or remove an annotation that falls outside a shortened composition.

Volume automation multiplies the carrier before its existing boundary envelope. Each scene starts with a point at frame zero. Add ordered points inside the scene: Step holds the previous value until the new point, while Linear ramps into the new value. Gain 1 preserves the authored carrier level; gain 0 silences it. Trimming a scene through a ramp retains the interpolated terminal gain. Carrier frequency and duty are fixed within a scene; use scene boundaries to change them. Authored timeline lanes remain carrier-only; live preview offers optional procedural ambient background controls (30 min and 8 h windows, bounded 8 s preview, and carrier-headroom clamping) without altering saved timeline revisions or export stems, and Audio Studio's Functional carriers workspace provides claim-governed harmonic triads, narrowband `1/f^alpha` velvet-pink envelopes, `-16 LUFS` / `-1 dBTP` linear mastering, and uncalibrated IEC 61672-1 `LAeq` dose estimation. [Signal visuals](signal-visuals.md) optionally observe the existing player without adding a timeline stimulus or export stem.

Inspect frame shows the current draft’s carrier, phase, automation multiplier, master level, renderer version and stereo identity route. Independent carriers have no external source version. It identifies the latest stored revision separately. Inspection refuses fractional or out-of-range frames; seeking also requires a frame inside the active saved revision. Save timeline and autosave retain encrypted server revisions; Undo timeline edit restores a previous local draft. The same conflict, retry, import, export and account-lifecycle rules apply as for generator projects.

Play saved timeline is explicit and uses one real player at the authored rate. A new start uses the existing account listening admission and the complete authored duration. The display shows the server-counted allowance; saving, inspection, pause, resume and seek consume no additional start. Failed admission retains the current valid player. Stop or leaving during preparation cancels the unstarted reservation. Each deliberate replacement is a new start tied to its saved revision and digest; an uncertain admission response retains its intent for retry. Free starts require the server connection, and paid offline rights follow the existing verified policy. Pause, Resume, Seek to inspected frame and Stop control that player. Draft edits and later saves retain the active revision until you deliberately play a saved replacement. The transport displays the revision and current frame it is playing. A device that cannot provide the authored rate refuses playback. Invalid replacement content leaves the valid player intact; playback or transport failures stop the affected player and display their reason. Account changes and leaving the editor dispose the player. Export project retains portable project JSON. [Saved exports](studio-exports.md) separately create owned audio jobs or an optional audiovisual review package using explicit server export fields. Live signal visuals remain separate and are not exported as timeline stems.

Generator projects retain fluctara.studio-project.v1 and fluctara.studio-export.v1. Timelines use fluctara.studio-project.v2 and fluctara.studio-export.v2, with no source or ownership authority in the portable file. Content and envelope versions must match. Timeline content is bounded to 64 scenes, 128 volume points per scene, 128 annotations, six hours and 65536 canonical UTF-8 bytes. Unknown fields, versions and interpolation rules are refused. Existing v1 canonical content and digests remain readable and importable. Disabling Studio writes prevents new revisions without removing the schema, saved history or existing player.

If cancellation or its allowance refresh cannot be confirmed, playback stays stopped and the timeline shows Retry allowance update. This retries the same reservation and verifies the account allowance before another start. A lost acknowledgment does not imply that the server failed to cancel; an already-started session remains counted.

The saved-project library retains explicit validation and sign-in, conflict, missing-project and storage-unavailable messages. A failed connection or unreadable JSON shows “Could not load projects.” for catalogue reads and “Project operation failed.” for other operations. Refresh or retry after restoring the connection; failed operations retain their draft and retry identity. A malformed import is refused before any upload.
