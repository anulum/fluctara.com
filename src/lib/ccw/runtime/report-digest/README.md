# `runtime/report-digest`

Pure-TypeScript report-list aggregation, schedule validation, and
RFC 4180 CSV export. Consumed by `src/routes/app/reporting/+page.svelte`
to summarise completion stats, flag stale reports, classify
schedules by period, and export reports to CSV client-side without
a server round-trip.

## Public surface

| Export | Signature | Purpose |
| --- | --- | --- |
| `summariseReports` | `(reports, now?) => ReportDigest` | Status histogram, per-type breakdown with completion subtotal, stale count (non-complete reports older than `STALE_DAYS = 7`), average age in days, most-recent / oldest pointers. |
| `classifySchedule` | `(schedule) => ClassifiedSchedule` | Resolve a schedule's frequency string into one of `hourly` / `daily` / `weekly` / `monthly` / `unknown` (word-boundary match so "bimonthly" is NOT captured as monthly), attach the minutes-per-period and a warning when an active schedule's frequency cannot be classified. |
| `normaliseReport` | `(raw) => ReportRecord \| null` | Accept snake_case and camelCase envelopes, fall back to `name` for the type, coerce `status` to the canonical enum. |
| `reportsToCsv` | `(reports) => string` | RFC 4180 CSV with header `id,type,status,created_at,completed_at`. Escapes commas, double-quotes (as `""`), and newlines. Empty input returns just the header. |

## Types + defaults

`ReportRecord`, `ScheduleRecord`, `ClassifiedSchedule`, `ReportDigest`.
`STALE_DAYS = 7`. `PERIOD_MINUTES` maps each period to minutes (60
for hourly, 1440 for daily, 10080 for weekly, 43200 for monthly).

## Classification

```
ReportStatus = 'complete' | 'pending' | 'failed' | 'in_progress' | 'unknown'
```

`normaliseStatus` lower-cases and strips internal whitespace
(`"in progress"` → `"in_progress"`) before looking up against the
enum; anything else falls to `'unknown'`.

```
SchedulePeriod = 'hourly' | 'daily' | 'weekly' | 'monthly' | 'unknown'
```

Frequency classification uses word-boundary regex so:

| Frequency string | Classified as |
| --- | --- |
| `hourly`, `per hour`, `every hour` | hourly |
| `daily`, `per day`, `every day` | daily |
| `weekly`, `per week`, `every week` | weekly |
| `monthly`, `per month`, `every month` | monthly |
| `bimonthly`, `biweekly`, `quarterly`, `` | unknown |

An active schedule with an `unknown` period earns a warning; a
paused schedule with the same frequency does not (user already
knows it is disabled).

## Stale-report rule

```
stale(report) = report.status !== 'complete'
             ∧  ageDays(report.createdAt, now) > STALE_DAYS
```

Reports missing a parseable `createdAt` are ignored by the stale
counter.

## Performance

Typical input sizes (≤ 50 reports, ≤ 20 schedules) run in
single-digit microseconds. Not included in the 2026-04-18 bench
pass; can be added if N grows.

## Invariants

- Empty input → all-zero `ReportDigest`, `completionRate = 0`,
  no `mostRecent` / `oldest`, empty `byType`.
- `reportsToCsv([])` → the header line only (never an empty string).
- `classifySchedule` never throws on missing fields; unknown
  frequency + inactive produces no warning.
- `normaliseReport` returns `null` when the record has neither
  `id` nor `report_id`.

## Tests

`__tests__/digest.test.ts` — 23 tests. Coverage: 100 % lines /
100 % functions / ~96 % branches.
