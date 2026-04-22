# Frontend Cloud Cleanup

Date: 2026-04-21
Branch: main

Summary:
- Removed the redundant page-local mobile-app shortcut from the cloud page.
- Kept the shared cloud navigation family as the only launcher path for that
  surface.
- Added a tracker note so the remaining cloud/account polish stays visible in
  future parity handoffs.

Validation:
- `npm run check`

Result:
- `npm run check`: 0 errors, 0 warnings

Files:
- `src/lib/ccw/core/navigation/families.ts`
- `src/lib/ccw/core/navigation/__tests__/families.test.ts`
- `src/routes/app/cloud/+page.svelte`
- `docs/internal/FRONTEND_PARITY_MASTER_PLAN_2026-04-21.md`
