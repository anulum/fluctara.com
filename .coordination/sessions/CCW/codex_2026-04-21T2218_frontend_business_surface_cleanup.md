# Frontend Business Surface Cleanup

Date: 2026-04-21
Branch: main

Summary:
- Centralised the developer portal's support links into a dedicated developer
  family.
- Removed the redundant enterprise/partner launcher row leftovers from the
  enterprise and partners hubs.
- Kept enterprise anchored to the shared research family instead of carrying
  a separate page-local shortcut strip.
- Added a tracker note so the business and partner surfaces stay visible in
  future parity handoffs.

Validation:
- `npm run check`
- `./node_modules/vitest/vitest.mjs run src/lib/ccw/core/navigation/__tests__/families.test.ts`

Result:
- `npm run check`: 0 errors, 0 warnings
- `vitest`: 28 passed

Files:
- `src/lib/ccw/core/navigation/families.ts`
- `src/lib/ccw/core/navigation/__tests__/families.test.ts`
- `src/routes/app/developer/+page.svelte`
- `src/routes/app/enterprise/+page.svelte`
- `src/routes/app/partners/+page.svelte`
- `docs/internal/FRONTEND_PARITY_MASTER_PLAN_2026-04-21.md`
