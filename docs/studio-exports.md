<!-- SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Saved audio export guide -->

# Export saved audio

Export saved audio uses the committed revision, including its original sample rate and stereo routing. Choose WAV with a 16-bit or 24-bit integer master or 32-bit float master; FLAC supports 16-bit and 24-bit masters. MP3 uses 320 kbps compression of the selected master and requires a saved rate of 32000, 44100 or 48000 Hz. Export does not resample the project. A looping timeline can export an explicit 1–32 cycles; other projects export one cycle. Linked source audio, ambient and visual stems are unavailable.

If you select MP3 and then open a project with an unsupported sample rate, choose WAV or FLAC before creating its export. Switching from a looping timeline to another project also requires setting Loop cycles back to one.

Create audio export reserves one unit from the existing account export capacity. The panel shows actual queued, running, completed, failed or cancelled state. Cancellation is a request until the worker confirms it stopped; a completed file remains completed. A lost submission response can be retried with the same original settings. After a confirmed terminal result, another deliberate creation starts a new operation. Closing the page stops waiting while the server retains its original job. A worker startup failure ends the original job once its process custody is confirmed stopped. It does not silently retry or charge a replacement; another deliberate creation starts a new operation.

Your saved exports lists owned original jobs. Refresh export history and Load more exports recover earlier records without generating them again. Download verified audio renews a two-minute account-bound permission and verifies the completed file length, media type and SHA-256 before saving. The receipt also names the original frame count, master precision, PCM digest, observed sample peak and number of samples clipped before encoding. A peak above one is not a loudness or true-peak measurement, and export applies no additional normalization. Account changes clear the private panel state and pending requests.

Before displaying an export, the client recomputes the frozen manifest's SHA-256 from its complete canonical UTF-8 representation and verifies the receipt's binding to that manifest. Altered settings or renderer metadata refuse validation even when the job and receipt advertise the same digest.

Export processing can be disabled while original jobs and completed downloads remain readable. Privacy portability includes original frozen settings and measured receipts. Under the current billing retention policy, account erasure retires optional export processing while retained encrypted inputs, completed assets and named partial files await the owner's retention decision; this does not claim physical or backup erasure.

## Export a saved audiovisual package

Save the desired project revision, then choose **Check audiovisual export availability**. The server supplies its current export fields; this does not translate the live signal visualiser into a different pattern. Live analyser and seeded-point scenes are unavailable in this exporter. When available, choose the master precision, even pixel dimensions and reduced frame-rate fraction. Supported output is 640–1920 pixels wide and 360–1080 high, at 1–60 frames per second; 30000/1001 is supported. AAC derivatives require an original saved rate of 8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000, 64000, 88200 or 96000 Hz. The exporter does not resample.

The first visual cue begins at original audio frame zero. Add further cues at increasing whole audio-frame positions inside the saved duration. Each cue must occupy an output video frame. The panel shows its first video frame and initial field angle. The unsigned phase seed sets the initial fraction of one turn; geometry turns once per 16 seconds. This is decorative motion. Unsupported or incomplete visible edits disable creation rather than silently submitting the previous valid value.

**Create audiovisual export** uses the same owned job, capacity, cancellation and retry rules as audio export. Every actual decoded frame and transition is checked. Individually available fields can still form an abrupt transition that fails screening; adjust the authored cue rather than assuming every combination is deliverable. A failed attempt does not publish a partial package. Keep its original operation when retrying an uncertain request; another deliberate creation after a confirmed terminal result starts a new attempt.

**Download verified review package** saves the complete ZIP after file length, media type and SHA-256 verification. The package contains `master.nut` (lossless FFV1 video and original PCM), `audio.wav` (original audio master), `upload.mp4` (H.264/AAC derivative), `preview.mp4` (first up-to-ten-second prefix), `poster.png`, `delivery.json` and `review.txt`. The MP4 soundtracks are compressed; exact original PCM belongs to the two masters. The poster and preview use the same original revision and server renderer as the final file.

Choose **Load verified video preview** to verify the original package and display its poster and native video controls. Playback is explicit, initially muted, and has no autoplay. **Open motionless poster** offers the static alternative. Stop other audio before unmuting. Reopening an original job from export history preserves its revision even after a newer project save. Account changes stop the preview, clear pending actions and release its media source and temporary URLs.

The delivery document records exact frame mapping, dimensions, colour interpretation, renderer and dependency hashes, original audio digest, measured stream/duration/screening observations, asset hashes, source attribution and claim labels. For N original audio frames at R Hz and frame rate p/q, the video has ceil(N*p/(R*q)) frames; video frame k maps to floor(k*R*q/p). The final image may remain until the end of that video frame, beyond the last audio sample. A preview uses whole video frames up to ten seconds and the corresponding whole original audio-sample prefix. Lossless RGB values retain the server palette; compressed MP4 colour is tagged BT.709. These digital checks do not establish physical display calibration, tolerability or a medical outcome. Encoded byte equality across different operating systems or encoder builds is not promised.

`review.txt` supplies an editable title/description draft. The ZIP also includes the saved project settings and annotations in `delivery.json`; review them before sharing it. Review the actual media, source permissions and attribution before uploading. The renderer's software licence does not grant a new distribution licence for source media. Creating or downloading this offline candidate never uploads or publishes it. Disabling new audiovisual admission leaves completed jobs, verified downloads and original previews accessible.
