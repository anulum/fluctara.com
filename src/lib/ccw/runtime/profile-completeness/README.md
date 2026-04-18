# `runtime/profile-completeness`

Pure-TypeScript profile scoring + consent-envelope summariser.
Consumed by `src/routes/app/profile/+page.svelte` to show a
completeness percentage, a consent breakdown, and a ranked list of
recommended actions without a server round-trip.

## Public surface

| Export | Signature | Purpose |
| --- | --- | --- |
| `computeCompleteness` | `(profile, required?) => ProfileScorecard` | Score a free-shape profile against a required-field list; completenessPct = filled required / total required. Optional fields are reported but do not drag the percentage. |
| `summariseConsent` | `(consent, critical?) => ConsentSummary` | Accept either the flat `{category: state}` map or the `{consents: [{category, state, timestamp}]}` envelope. Coerce booleans + yes/no/accepted/declined/true/false/revoked strings into `'granted' \| 'denied' \| 'pending'`. |
| `recommendedActions` | `(scorecard, consent) => string[]` | One action per missing required field and per missing critical consent. |

## Types + defaults

`ProfileField` (`key`, `status`, `required`, `label?`), `ProfileScorecard`
(`totalFields`, `filledFields`, `missingRequired`, `completenessPct`,
`fields`), `ConsentEntry` (`category`, `state`, `timestamp?`),
`ConsentSummary`.

`DEFAULT_REQUIRED_FIELDS = ['display_name', 'email', 'chronotype', 'primary_goal', 'time_zone']`.
`CRITICAL_CONSENT_CATEGORIES = ['health_data', 'personalization', 'analytics']`.

## Field-status resolution

| Value | Status |
| --- | --- |
| `null` / `undefined` | empty |
| `''` / whitespace-only string | empty |
| Non-finite number (`NaN`, `±Infinity`) | empty |
| `true` / `false` | filled |
| Finite number | filled |
| Non-empty string | filled |
| Empty array or empty object | empty |
| Array with at least one empty entry | partial |
| Object with at least one empty entry | partial |
| Function / Symbol / anything else | empty |

## Consent state normalisation

| Input | State |
| --- | --- |
| `true` | granted |
| `false` | denied |
| `'granted'`, `'yes'`, `'accepted'`, `'true'` (case-insensitive) | granted |
| `'denied'`, `'no'`, `'declined'`, `'false'`, `'revoked'` (case-insensitive) | denied |
| Anything else | pending |

Legacy envelope keys `status` / `granted` on array entries fall back
to `state` automatically.

## Invariants

- Empty / null / undefined profile → `completenessPct = 0`.
- Empty required list → `completenessPct = 100` (nothing to fail).
- `consents` and underscore-prefixed keys are skipped in the flat-map
  form (so `{ _internal: 'x' }` doesn't become a category).
- `recommendedActions` returns `[]` when every required field is
  filled AND every critical consent is granted.

## Tests

`__tests__/score.test.ts` — 23 tests. Coverage: 100 % stmts /
100 % branches / 100 % functions / 100 % lines (only the third
runtime module to hit 100 % across every axis under v8).
