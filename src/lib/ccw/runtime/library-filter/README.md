# `runtime/library-filter`

Pure-TypeScript search / filter / sort / group-by-category helpers
over a flat `LibraryItem` array. Consumed by
`src/routes/app/favorites/+page.svelte` to drive the protocol-library
search + category chips + sort control; shape is reusable for
`/app/marketplace-browse`, `/app/protocols`, and any future catalogue
surface.

## Public surface

| Export | Signature | Purpose |
| --- | --- | --- |
| `scoreQuery` | `(query, text) => number` | 0–1 match score: exact prefix → 1, mid-string substring → 0.85, token-coverage fallback → `(hits/tokens) · 0.7`, no match → 0. |
| `searchItems` | `(items, query) => ScoredItem[]` | Score every item against a query, drop zero-score matches, return sorted by score desc / name asc. Empty query returns every item with score 0. |
| `filterItems` | `(items, filter?) => LibraryItem[]` | Apply a `LibraryFilter` (query, categories allowlist, duration bounds, sort). Sort happens after filter so the output is already UI-ready. |
| `categoryCounts` | `(items) => CategoryCount[]` | Count items per category, sort by count desc / name asc. Items without a category are bucketed as `'uncategorised'`. |

## Types

`LibraryItem` (id required; name / description / category / tags /
durationSeconds / createdAt optional), `LibraryFilter`, `SortField`
(`'name' | 'category' | 'duration' | 'createdAt'`), `SortDirection`,
`CategoryCount`, `ScoredItem`.

## Search scoring

Exact literal phrase match outranks token-level matching:

```
if text.includes(query)  →  text.startsWith(query) ? 1 : 0.85
else if any token matches → (hitCount / tokenCount) · 0.7
else                     → 0
```

The 0.7 cap keeps sub-string matches strictly below the literal
phrase tier so the user's typed phrase always floats to the top.

## Sort

- `name` / `category`: `localeCompare`, `''` fallback for undefined.
- `duration`: numeric, `0` fallback for undefined.
- `createdAt`: ISO `Date.parse`, `0` fallback for undefined or
  unparseable input.

Direction defaults to `'asc'`.

## Invariants

- A filter with no fields returns the input array unchanged.
- `searchItems` with an empty / whitespace-only query returns every
  item (score 0); `filterItems` with `query: '   '` is treated as
  "no query".
- `categoryCounts` on an empty input returns `[]`.
- Items without a category fall back to the literal string
  `'uncategorised'` in counts, and to `''` in `category`-sort.
- No built-in regex or DOM dependency — usable inside a Web Worker.

## Tests

`__tests__/filter.test.ts` — 35 tests. Coverage: 100 % lines /
100 % functions / ~96 % branches.
