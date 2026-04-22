# Fluctara Deployment Map

**Project:** `fluctara.com`
**Date:** 2026-04-22
**Status:** Internal deployment reference

This document explains the four layers future agents need to keep straight:

1. the source repository
2. the live frontend
3. the live backend
4. how the two live systems relate to each other

## 1. Source Repository

- Repository: `anulum/fluctara.com`
- Canonical branch: `main`
- Contents:
  - the frontend application
  - internal documentation
  - build and deployment helpers
- Publication path:
  - changes are merged through GitHub
  - direct pushes to `main` may be blocked by repository rules

This repository is the source of truth for the frontend codebase and the
internal documentation that describes it.

## 2. Live Frontend

- Public URL: `https://fluctara.com`
- Hosting: Hetzner
- Deployment source:
  - the built frontend output from this repository
  - uploaded into the public web root
- What it serves:
  - the current UI
  - the current frontend routes and shell
  - the static artifacts produced by the frontend build

The live frontend is not a separate source repository. It is the deployed
result of `anulum/fluctara.com`.

## 3. Live Backend

- Public URL: `https://api.fluctara.com`
- Hosting: Hetzner
- Purpose:
  - API runtime
  - server-side data and business logic
  - endpoint compatibility for the frontend and external clients
- Health check:
  - `GET /health` is the simplest live verification endpoint

The backend is deployed separately from the frontend. It is still part of the
same product system, but it has its own runtime and release cycle.

## 4. Relationship Between Them

The current production shape is:

```text
anulum/fluctara.com (source repo)
        │
        ▼
frontend build output
        │
        ▼
https://fluctara.com (live frontend on Hetzner)
        │
        ├── calls REST/WebSocket APIs
        ▼
https://api.fluctara.com (live backend on Hetzner)
```

Operationally:

- the frontend repo owns the UI, route structure, and internal docs
- the live frontend is the deployed UI for users
- the live backend is the deployed API for the UI and external integrations
- frontend and backend are deployed independently, but they must remain
  compatible
- if the frontend changes API expectations, the backend must be checked too
- if the backend changes route shape or wire formats, the frontend must be
  checked too

## Practical Rules For Agents

1. Make frontend code changes in `anulum/fluctara.com`.
2. Merge through GitHub, not direct pushes to `main`, when repo rules require it.
3. Treat `https://fluctara.com` as the live UI and `https://api.fluctara.com`
   as the live API.
4. Keep the two deployments aligned, but do not assume they share the same
   release mechanism.
5. Document deployment or compatibility decisions here when they matter for
   future agents.

## Ops Cheatsheet

### Frontend Verify

```bash
npm run check
./node_modules/vitest/vitest.mjs run src/lib/ccw/core/navigation/__tests__/families.test.ts
```

### Backend Verify

```bash
./.venv/bin/ruff check src/fluctara
./.venv/bin/mypy src/fluctara
./.venv/bin/pytest tests/unit/test_startup.py tests/integration/test_final_routes.py -q
```

### Frontend Publish

```bash
git checkout main
git pull --ff-only origin main
git checkout -b codex/<publish-branch>
git push -u origin codex/<publish-branch>
```

Then open a PR into `main`, wait for the required `build` check to pass,
merge the PR, and deploy the built frontend output to `https://fluctara.com`.

### Backend Health Check

```bash
curl -fsS https://api.fluctara.com/health
```

Expected result:

```json
{"api":"ok","version":"0.1.0","database":"ok","status":"ok"}
```
