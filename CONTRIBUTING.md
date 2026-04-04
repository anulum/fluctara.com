# Contributing to Fluctara.com

## Development Setup

```bash
npm ci
npm run dev
```

## Code Quality

```bash
npm run check          # svelte-check + TypeScript
npm run lint           # ESLint
npm run format         # Prettier
npm run test           # Vitest
npm run test:e2e       # Playwright
```

## Commit Conventions

Use conventional commits: `feat:`, `fix:`, `docs:`, `style:`, `refactor:`, `test:`, `chore:`.

## Pull Requests

- Branch from `main`
- Ensure `svelte-check` and `npm run build` pass
- Branch protection requires CI to pass before merge

## SPDX Headers

Every `.ts`, `.svelte`, and `.js` source file must have the 7-line SPDX header. See existing files for format.

---

© 1996–2026 Miroslav Šotek. All rights reserved.
