# Frontend Collaboration / Messaging Crosswire

Date: 2026-04-21
Branch: main

Summary:
- Centralised the collaboration / messaging navigation surface in the shared
  frontend manifest.
- Rewired the messages page to use the shared collaboration/messaging family
  and removed the ad hoc alerts shortcut.
- Kept notification preference controls in the page body, but moved the related
  notification surfaces into the shared navigation set.
- Added a tracker note so the family stays visible in future parity handoffs.

Validation:
- `npm run check`
- `./node_modules/vitest/vitest.mjs run src/lib/ccw/core/navigation/__tests__/families.test.ts`

Result:
- `npm run check`: 0 errors, 0 warnings
- `vitest`: 25 passed

Files:
- `src/lib/ccw/core/navigation/families.ts`
- `src/lib/ccw/core/navigation/__tests__/families.test.ts`
- `src/routes/app/messages/+page.svelte`
- `docs/internal/FRONTEND_PARITY_MASTER_PLAN_2026-04-21.md`
