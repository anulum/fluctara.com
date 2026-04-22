# Frontend Voice Family Crosswire Follow-up

Date: 2026-04-21

## Summary

Collapsed the remaining voice command page-local links into the shared voice
and forecasting manifest.

## Updated Route

- `src/routes/app/voice-commands/+page.svelte`

## Shared Navigation

- `src/lib/ccw/core/navigation/families.ts`
- `src/lib/ccw/core/navigation/__tests__/families.test.ts`

## Tracker

- `docs/internal/FRONTEND_PARITY_MASTER_PLAN_2026-04-21.md`

## Verification

- `npm run check`
- `./node_modules/vitest/vitest.mjs run src/lib/ccw/core/navigation/__tests__/families.test.ts`
