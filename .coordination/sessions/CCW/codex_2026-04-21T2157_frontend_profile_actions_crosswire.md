# Frontend Profile Actions Crosswire

Date: 2026-04-21
Branch: main

Summary:
- Centralised the profile hub's top-level account jump buttons into a shared
  navigation family.
- Kept the existing profile family links for the broader profile surface, but
  removed hardcoded hero-action buttons from the profile page.
- Added a tracker note so the profile/account surface stays visible in future
  parity handoffs.

Validation:
- `npm run check`
- `./node_modules/vitest/vitest.mjs run src/lib/ccw/core/navigation/__tests__/families.test.ts`

Result:
- `npm run check`: 0 errors, 0 warnings
- `vitest`: 25 passed

Files:
- `src/lib/ccw/core/navigation/families.ts`
- `src/lib/ccw/core/navigation/__tests__/families.test.ts`
- `src/routes/app/profile/+page.svelte`
- `docs/internal/FRONTEND_PARITY_MASTER_PLAN_2026-04-21.md`
