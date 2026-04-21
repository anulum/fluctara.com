Frontend response-control cross-wire batch on `main`.

Changes:
- Added `responseControlFamilyLinks` to the shared navigation manifest.
- Rewired `alerts`, `monitor`, and `spaceweather` to the shared response-control family.
- Updated the frontend parity tracker with the response-control family note.

Validation:
- `npm run check`
- `./node_modules/vitest/vitest.mjs run src/lib/ccw/core/navigation/__tests__/families.test.ts`

Result:
- `svelte-check` clean: 0 errors, 0 warnings
- family navigation tests: 24 passed
