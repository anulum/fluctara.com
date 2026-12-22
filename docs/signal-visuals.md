<!-- SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Actual signal observation and optional artistic drawing -->

# Observe audio in Studio

Choose Show signal visuals beside timeline playback or a generated audio result.
Opening the view does not start audio. Use the existing Play control; its listening
admission, volume, balance, pause, seek and Stop still belong to that player.
Hide signal visuals releases the optional observation branch and drawing loop.
The gallery's Observe your audio in Studio link opens this workspace.

Choose waveform, spectrum, spectrogram or Lissajous for signal views. Wave and
field are artistic interpretations. Select left or right explicitly; anti-phase
stereo is never silently averaged into a mono display. Lissajous pairs actual
left and right samples on its horizontal and vertical axes. Waveform preserves
the minimum and maximum samples for each pixel column. Spectrum and spectrogram
retain the strongest bin per column when their bins outnumber pixels.

## Units and windows

FFT window choices are 512, 2048 and 4096 sample frames, using the browser's
native Blackman window and zero temporal smoothing. The view displays the actual
sample rate, window duration and Hz per bin. Resolution is sample rate divided
by window length; a frequency between bins need not land on one exact bin.
Spectrum covers 0 Hz through the represented frequencies below Nyquist, with
analyser dB displayed from −100 to 0. This is digital analysis, not acoustic SPL.
RMS and sample peak use digital full-scale fractions. Silence has zero RMS and
no finite spectral peak, correlation or relative phase.

Band energy sums squared linear native FFT magnitudes in the selected half-open
frequency band: lower boundary included, upper boundary excluded. Offered bands
are 0–200, 200–2000 and 2000–20000 Hz, clipped at actual Nyquist. They are visual
bindings, not frequency controls. Stereo correlation is the normalised sample
product. Relative phase is right minus left, projected onto the strongest
selected-channel native FFT bin and wrapped into −π..π radians. These are window
observations, not a claim of one phase angle for an arbitrary broadband signal.

## Artistic and accessibility controls

Choose RMS, measured band energy, relative phase or elapsed content time as the
artistic binding. The seed is an unsigned 32-bit integer. Geometry is reconstructed
from seed, content frame, sample rate, quality and binding value. Elapsed binding
reconstructs the same geometry when seeking back to the same frame. Signal bindings
use newly observed analyser windows; seeking does not promise identical live samples.

Pause visuals freezes the display while audio continues. Static snapshot reads one
frame without starting an animation loop. A paused-audio snapshot explicitly labels
the held native window and frozen content frame, and supplies no drawing-lag
estimate. This also reconstructs elapsed-bound artistic geometry at a paused seek
position. Resume visuals is deliberate. Reduced
motion starts with visual animation paused; switching reduced motion on also pauses
it. Switching the preference off does not automatically resume. All settings have
labels and work with the keyboard. Choose cyan, amber or violet independently.

Visual fullscreen includes the existing transport where available. Exit visual
fullscreen or Escape returns to the normal page. A fullscreen refusal retains the
embedded view and displays its reason. Audio Stop remains the existing transport
control. Low, medium and high quality cap drawing at approximately 10, 20 and 30
observations per second and at 32, 64 and 128 spectrogram rows. Artistic geometry
uses 24, 64 or 128 points. Slow scheduling can decrease visual quality; it does not
change audio generation, sample rate, gain, pan or transport. The selected quality
is the ceiling. Changing settings restores that ceiling and clears signal history.

## Timing and recovery

Content frame and transport epoch identify the current source. A seek or replacement
clears old history. A hidden tab suspends observations and releases the owned branch;
returning resumes only when visual animation was already enabled. Private samples,
readouts and timing observations remain in memory and are not sent to a server.

The readout reports audio-context time and host read/draw times. When available,
getOutputTimestamp maps context time to a host estimate only while the audio
context is running. A suspended context reports no output mapping, even if the
browser retains its last timestamp. Resuming uses a current mapping once available.
The signed drawing offset can be negative; it is not clamped to manufacture zero
latency. Exact analyser sample boundaries and display photon time are unavailable.
This estimate does not replace the player's output-latency contract or qualify
physical synchronisation.
Missed visual intervals describe host scheduling, without identifying their cause.

A lost or unavailable canvas, closed audio context or drawing failure stops the
optional renderer and displays fixed recovery text. Audio controls remain available.
Close and reopen visuals to retry; restoration does not start audio. Closing or
changing accounts releases the observer and clears old private signal state.

These browser scenes cannot be exported or sold as server-equivalent output. Audio
export retains its original saved settings and receipt. Live modulation, visual
stems and audiovisual export require their own qualified implementations. Rollback
removes optional visual wiring while preserving the player, saved revisions,
listening admission, audio downloads and static gallery.

## Qualification and measured drawing cost

Run `pnpm test:cov:signal-visuals` for the native browser observation, drawing,
recovery and coverage gate. Run `pnpm test:e2e:signal-visuals-real` against an
authorised backend checkout selected by `FLUCTARA_E2E_BACKEND_ROOT` for the saved
timeline, quick render and saved generator journeys. These use headed Chromium;
on Linux without a display, prefix the command with `xvfb-run --auto-servernum`.
Install the browsers with `pnpm exec playwright install --with-deps chromium chrome` first.
`pnpm test:signal-players` exercises the shared media component and a real saved
timeline against one disposable backend. The aggregate coverage chain includes
both the complete visual-module gate and this authenticated transport integration.

`pnpm bench:signal-visuals /absolute/new/owned/directory` measures all 324
combinations of 44100/48000 Hz, three FFT windows, three qualities, tone/square/
silence and six scenes. The output directory must not already exist. An optional
final argument of `44100` or `48000` measures its 162 combinations. Each row uses
five warm-ups, twenty measurements with actual audio-clock advancement between
them, and native animation receipts. Reports record source hashes, browser and
host identity, process CPU, drawing times and missed observation intervals.
Since 22 December 2026 each row also states the uncertainty of its mean time, as
described under [measured native cost](signal-routing.md#measured-native-cost).
The values below come from earlier runs and state none.

On 2026-11-19, Google Chrome 157.0.8103.50 on the shared Samsung host (Intel
i5-11600K) completed all 324 combinations across both sample rates. The
following values are the largest row median and largest row 95th percentile
across each quality's 108 combinations; they are not percentiles pooled across
the entire matrix.

| Quality | Largest row median | Largest row p95 | Largest missed-interval count |
| --- | ---: | ---: | ---: |
| Low | 5.3 ms | 8.7 ms | 0 |
| Medium | 14.6 ms | 16.9 ms | 1 |
| High | 24.7 ms | 32.6 ms | 1 |

Earlier measurements on 2026-10-08 with Google Chrome 154.0.8037.57 on the same
host (and baseline commit `0ec788dc727461c0a2178fa97f8486919def0ca6`) recorded
largest row medians of 7.5, 18.9 and 45.8 ms (baseline 7.1, 18.1 and 47.2 ms).
Shared-host measurements across separate windows cannot attribute timing
variation to a source change alone. To replay a baseline at a selected rate,
append `44100 --baseline-ref <exact-40-character-commit>` or its `48000`
equivalent to the benchmark command. Both source versions must pass the same
native acceptance checks and retain their raw samples and source hashes.

These include production observation, metrics and drawing at 640×240 pixels,
with filled spectrogram history. They show the quality/cost tradeoff on a loaded
host, without a production performance guarantee. High quality can miss visual
intervals; the bounded renderer lowers quality after sustained scheduling gaps.
Audio generation remains on its existing transport and is exercised during slow
drawing, hidden tabs and canvas loss. This benchmark measures no acoustic or
display photon latency. Existing native DSP implementations are unchanged.
