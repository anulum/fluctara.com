# Frontend AV Studio Cleanup

- Date: 2026-04-22T20:40
- Branch: `main`
- Repo: `FLUCTARA.COM`

## Summary

Removed the redundant `Open immersive` hero CTA from `src/routes/app/av-studio/+page.svelte`
because the `Immersive` destination already exists in the shared experience
family row.

Updated the frontend parity tracker to record that this was launcher duplication
noise, not parity debt.

## Validation

- `npm run check`

## Notes

- No push was performed.
