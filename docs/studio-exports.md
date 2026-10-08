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
