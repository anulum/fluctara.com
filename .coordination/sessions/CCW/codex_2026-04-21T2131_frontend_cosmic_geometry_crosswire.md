Frontend cosmic / geometry / protocol cross-wire batch on `main`.

Changes:
- Added `cosmicGeometryFamilyLinks` and `protocolActionFamilyLinks`.
- Rewired `protocols`, `cosmic`, `cgp`, and `crossmodal` to shared navigation families.
- Updated the frontend parity tracker with the geometry/protocol family note.

Validation:
- `npm run check`
- `./node_modules/vitest/vitest.mjs run src/lib/ccw/core/navigation/__tests__/families.test.ts`

Result:
- `svelte-check` clean: 0 errors, 0 warnings
- family navigation tests: 21 passed
