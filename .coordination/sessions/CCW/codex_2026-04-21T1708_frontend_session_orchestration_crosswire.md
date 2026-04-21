# Frontend Session Orchestration Crosswire

Date: 2026-04-21

## Summary

Centralised the session setup and orchestration overlap into a shared
manifest and rewired the onboarding, preset, group, federated, and Lazarus
pages to use it.

## Updated Routes

- `src/routes/app/group/+page.svelte`
- `src/routes/app/federated/+page.svelte`
- `src/routes/app/onboarding/+page.svelte`
- `src/routes/app/presets/+page.svelte`
- `src/routes/app/lazarus/+page.svelte`

## Shared Navigation

- `src/lib/ccw/core/navigation/families.ts`
- `src/lib/ccw/core/navigation/__tests__/families.test.ts`

## Tracker

- `docs/internal/FRONTEND_PARITY_MASTER_PLAN_2026-04-21.md`

## Verification

- `npm run check`
- `./node_modules/vitest/vitest.mjs run src/lib/ccw/core/navigation/__tests__/families.test.ts`
