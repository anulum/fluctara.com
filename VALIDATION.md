# Validation

## Test Matrix

| Suite | Framework | Scope |
|-------|-----------|-------|
| Unit | Vitest | Store logic, API mocking, component behaviour |
| E2E | Playwright | Auth flow, navigation, key user journeys |
| Type check | svelte-check | TypeScript strict + Svelte diagnostics |

## CI Validation Gates

| Gate | Workflow | What it enforces |
|------|----------|------------------|
| svelte-check | `ci.yml` | Zero TypeScript/Svelte errors |
| npm run build | `ci.yml` | Production build succeeds |

---

© 1996–2026 Miroslav Šotek. All rights reserved.
