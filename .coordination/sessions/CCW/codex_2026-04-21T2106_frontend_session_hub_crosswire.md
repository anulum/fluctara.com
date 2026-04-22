Frontend session-hub cross-wire batch on `main`.

Changed:
- added `sessionHubFamilyLinks` in `src/lib/ccw/core/navigation/families.ts`
- added coverage in `src/lib/ccw/core/navigation/__tests__/families.test.ts`
- rewired shared launcher strips in:
  - `src/routes/app/sessions/+page.svelte`
  - `src/routes/app/export/+page.svelte`
- updated the canonical tracker in `docs/internal/FRONTEND_PARITY_MASTER_PLAN_2026-04-21.md`

Verification:
- `npm run check`
- `./node_modules/vitest/vitest.mjs run src/lib/ccw/core/navigation/__tests__/families.test.ts`

Status:
- `main` only
- no push
