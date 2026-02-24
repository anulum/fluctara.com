# fluctara.com — Agent Policy

Private web platform for Fluctara. SvelteKit frontend consuming the Fluctara API.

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
