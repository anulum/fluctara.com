# Frontend Notifications Actions Crosswire

Date: 2026-04-21
Branch: main

Summary:
- Centralised the notifications page's small action strip into a dedicated
  notification action family.
- Removed the page-local `Message prefs`, `Alerts`, and `Sync` buttons from the
  inbox metrics area.
- Added a tracker note so the notifications surface stays visible in future
  parity handoffs.

Validation:
- `npm run check`

Result:
- `npm run check`: 0 errors, 0 warnings

Files:
- `src/routes/app/notifications/+page.svelte`
- `docs/internal/FRONTEND_PARITY_MASTER_PLAN_2026-04-21.md`
