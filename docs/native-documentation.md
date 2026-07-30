# Native documentation contract

Public TypeScript contracts live beside their implementation as JSDoc. Broader
context stays in the [frontend README](../README.md), the backend architecture,
and production-path examples such as
[`src/app/profiles/page.test.tsx`](../src/app/profiles/page.test.tsx). Native docs
link to those sources instead of duplicating architecture or product claims.

Run the diff-aware gate against a base commit:

```bash
pnpm docs:check --base <commit>
```

The gate checks added or materially changed exported TypeScript signatures and
requires an adjacent JSDoc block. Its built-in negative control deliberately
passes an undocumented export to the checker and fails if that fixture is not
rejected. `scripts/check-native-docs.test.mjs` independently exercises the same
positive, negative, and private-symbol boundaries.

Useful documentation states input/output shapes, units, errors, state mutation,
browser/platform behavior, compatibility, and safety/scientific limits where
relevant. It describes implemented behavior; it cannot strengthen evidence or
marketing claims.

The frontend gate generates no publishable API bundle. The production build and
documentation checks remain local/CI artifacts unless a separate reviewed
publication workflow explicitly takes custody of them.
