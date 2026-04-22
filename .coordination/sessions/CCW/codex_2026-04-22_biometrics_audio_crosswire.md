# Biometrics Audio Crosswire

Date: 2026-04-22
Project: CCW / FLUCTARA.COM

## Summary

Wired the biometrics HRV coupling so the preview toggle now writes into
the shared audio runtime instead of only showing a modulation snapshot.

Changes made:

- added `previewVolumeFromModulation()` to the HRV audio link helper
- wired `src/routes/app/biometrics/+page.svelte` to `audio.setVolume()`
  while the coupling toggle is enabled
- restored the baseline master volume when the coupling is disabled or
  the page unmounts
- updated the frontend parity tracker to mark biometrics as a live
  crosswire

Validation:

- `npm run check`
- `./node_modules/vitest/vitest.mjs run src/lib/ccw/runtime/hrv-audio-link/__tests__/link.test.ts`

