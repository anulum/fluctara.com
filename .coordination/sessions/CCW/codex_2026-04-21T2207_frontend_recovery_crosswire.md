# Frontend Recovery Crosswire

Date: 2026-04-21
Branch: main

Summary:
- Centralised the recovery page's auxiliary launcher row into a dedicated
  recovery shortcut family.
- Removed the hardcoded `coherence`, `clinical`, `sessions`, and `docs`
  buttons from the recovery page body.
- Added a tracker note so the recovery surface stays visible in future parity
  handoffs.

Validation:
- `npm run check`
- `./node_modules/vitest/vitest.mjs run src/lib/ccw/core/navigation/__tests__/families.test.ts`

Result:
- `npm run check`: 0 errors, 0 warnings
- `vitest`: 27 passed

Files:
- `src/lib/ccw/core/navigation/families.ts`
- `src/lib/ccw/core/navigation/__tests__/families.test.ts`
- `src/routes/app/recovery/+page.svelte`
- `docs/internal/FRONTEND_PARITY_MASTER_PLAN_2026-04-21.md`
