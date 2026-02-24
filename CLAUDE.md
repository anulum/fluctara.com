# fluctara.com — Agent Policy

Private web platform for Fluctara. SvelteKit frontend consuming the Fluctara API.

## Repository Map

| Repo | Purpose | Visibility |
|------|---------|------------|
| `anulum/fluctara` | Engine + API + static site (`docs/site/` → `fluctara.com` via GitHub Pages) | Public |
| `anulum/fluctara.com` (this repo) | SvelteKit web platform (auth, billing, dashboard, session player) | Private |

The public landing page at `fluctara.com` currently serves from the `fluctara` repo's `docs/site/`. This repo will replace it once the authenticated platform is production-ready.

## Anti-Slop Policy

The GOTM monorepo Anti-Slop Policy applies in full.

## Architecture

- **SvelteKit** with TypeScript
- SSR for marketing/SEO pages, SPA for authenticated app
- WebSocket + WebAudio for real-time session player
- API gateway proxies to Fluctara backend

## What Lives Here (Private)

- Marketing site, landing pages
- User authentication, accounts, billing
- Session player UI
- Research portal
- Dashboard

## What Does NOT Live Here

- Engine logic (lives in `fluctara/` public repo)
- SCPN physics, audio synthesis, signal processing
- Device protocol implementations

## Session Logs & Handovers

All session logs go in the GOTM monorepo at `.coordination/sessions/CCW/`. Never place them in this repo.
