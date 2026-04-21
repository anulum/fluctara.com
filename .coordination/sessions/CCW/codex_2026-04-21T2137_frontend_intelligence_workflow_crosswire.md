Frontend intelligence / workflow cross-wire batch on `main`.

Changes:
- Added `intelligenceWorkflowFamilyLinks` to the shared navigation manifest.
- Rewired `ai-gen`, `natural-language`, `smart`, and `workflows` to shared family links.
- Updated the frontend parity tracker with the intelligence/workflow family note.

Validation:
- `npm run check`
- `./node_modules/vitest/vitest.mjs run src/lib/ccw/core/navigation/__tests__/families.test.ts`

Result:
- `svelte-check` clean: 0 errors, 0 warnings
- family navigation tests: 22 passed
