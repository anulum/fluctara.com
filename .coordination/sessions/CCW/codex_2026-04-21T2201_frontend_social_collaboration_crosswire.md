# Frontend Social Collaboration Crosswire

Date: 2026-04-21
Branch: main

Summary:
- Centralised the social collaboration launcher strip into a shared navigation
  family.
- Rewired both `community` and `multiperson` to use the same collaboration
  family instead of separate page-local launcher sets.
- Added a tracker note so the social collaboration surface stays visible in
  future parity handoffs.

Validation:
- `npm run check`
- `./node_modules/vitest/vitest.mjs run src/lib/ccw/core/navigation/__tests__/families.test.ts`

Result:
- `npm run check`: 0 errors, 0 warnings
- `vitest`: 26 passed

Files:
- `src/lib/ccw/core/navigation/families.ts`
- `src/lib/ccw/core/navigation/__tests__/families.test.ts`
- `src/routes/app/community/+page.svelte`
- `src/routes/app/multiperson/+page.svelte`
- `docs/internal/FRONTEND_PARITY_MASTER_PLAN_2026-04-21.md`
