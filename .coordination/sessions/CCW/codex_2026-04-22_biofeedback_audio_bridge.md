# Biofeedback Audio Bridge

Date: 2026-04-22
Branch: `main`
Project: `FLUCTARA.COM`

## What Changed

- Wired `/app/biofeedback` so the loaded closed-loop rule set can be
  normalized locally and applied into the shared audio runtime.
- Added an explicit `Audio bridge armed` toggle, an `Apply to audio`
  action, and a small log of the applied side-effects.
- Restored the baseline audio volume when the bridge is disabled or the
  page unmounts.

## Notes

- The page still keeps the raw backend rule records for display.
- Only the bridge path normalizes those records to
  `AdaptationRule[]` before calling `simulateRules()`.

## Validation

- `npm run check`

