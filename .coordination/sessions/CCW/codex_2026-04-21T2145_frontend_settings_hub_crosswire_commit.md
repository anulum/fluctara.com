Frontend settings hub cross-wire batch on `main`.

Changes:
- Added `settingsFamilyLinks` to the shared navigation manifest.
- Rewired the `settings` page to use the shared account/configuration family.
- Updated the frontend parity tracker with the settings family note.

Validation:
- `npm run check`
- `./node_modules/vitest/vitest.mjs run src/lib/ccw/core/navigation/__tests__/families.test.ts`

Result:
- `svelte-check` clean: 0 errors, 0 warnings
- family navigation tests: 23 passed
