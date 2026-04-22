# Frontend Experience Family Crosswire

Date: 2026-04-21

## Summary

Centralized the immersive / ritual navigation overlap into a shared manifest
and rewired the remaining experience pages to use it.

## Updated Routes

- `src/routes/app/xr/+page.svelte`
- `src/routes/app/breathpacer/+page.svelte`
- `src/routes/app/sleep/+page.svelte`
- `src/routes/app/coherence/+page.svelte`
- `src/routes/app/immersive/+page.svelte`

## Shared Navigation

- `src/lib/ccw/core/navigation/families.ts`
- `src/lib/ccw/core/navigation/__tests__/families.test.ts`

## Tracker

- `docs/internal/FRONTEND_PARITY_MASTER_PLAN_2026-04-21.md`

## Verification

- `npm run check`
- `./node_modules/vitest/vitest.mjs run src/lib/ccw/core/navigation/__tests__/families.test.ts`
