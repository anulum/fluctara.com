Frontend monitoring-family cross-wire batch on `main`.

Changed:
- added `monitoringFamilyLinks` in `src/lib/ccw/core/navigation/families.ts`
- added coverage in `src/lib/ccw/core/navigation/__tests__/families.test.ts`
- rewired shared top-bar launchers in:
  - `src/routes/app/clinical/+page.svelte`
  - `src/routes/app/devices/+page.svelte`
  - `src/routes/app/biometrics/+page.svelte`
  - `src/routes/app/cgm/+page.svelte`
  - `src/routes/app/closedloop-dashboard/+page.svelte`
- updated the canonical tracker in `docs/internal/FRONTEND_PARITY_MASTER_PLAN_2026-04-21.md`

Verification:
- `npm run check`
- `./node_modules/vitest/vitest.mjs run src/lib/ccw/core/navigation/__tests__/families.test.ts`

Status:
- `main` only
- no push
