Frontend health-insight cross-wire batch on `main`.

Changed:
- added `healthInsightFamilyLinks` in `src/lib/ccw/core/navigation/families.ts`
- added coverage in `src/lib/ccw/core/navigation/__tests__/families.test.ts`
- rewired shared top-bar launchers in:
  - `src/routes/app/brain-health/+page.svelte`
  - `src/routes/app/therapy/+page.svelte`
- updated the canonical tracker in `docs/internal/FRONTEND_PARITY_MASTER_PLAN_2026-04-21.md`

Verification:
- `npm run check`
- `./node_modules/vitest/vitest.mjs run src/lib/ccw/core/navigation/__tests__/families.test.ts`

Status:
- `main` only
- no push
