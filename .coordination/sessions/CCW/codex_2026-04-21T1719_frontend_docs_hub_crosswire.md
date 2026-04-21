# Frontend Docs Hub Crosswire

Date: 2026-04-21

## Summary

Centralised the module-map launcher overlap into a shared docs hub manifest
and rewired the docs page to use it.

## Updated Route

- `src/routes/app/docs/+page.svelte`

## Shared Navigation

- `src/lib/ccw/core/navigation/families.ts`
- `src/lib/ccw/core/navigation/__tests__/families.test.ts`

## Tracker

- `docs/internal/FRONTEND_PARITY_MASTER_PLAN_2026-04-21.md`

## Verification

- `npm run check`
- `./node_modules/vitest/vitest.mjs run src/lib/ccw/core/navigation/__tests__/families.test.ts`
