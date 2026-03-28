# fluctara.com — Architecture

## Overview

SvelteKit 2.20 web platform consuming the Fluctara API. Dark-first design, TypeScript strict, static adapter for CDN deployment.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | SvelteKit 2.20 + Svelte 5.0 |
| Language | TypeScript 5.7 (strict) |
| Build | Vite 6.0 |
| Adapter | `@sveltejs/adapter-static` |
| CSS | Custom properties + scoped Svelte styles |
| Charts | Canvas 2D (no external library) |
| Testing | Vitest (unit) + Playwright (E2E) |
| Fonts | Inter (sans) + JetBrains Mono (mono) |

## Directory Structure

```
src/
├── routes/                    # File-based routing
│   ├── +layout.svelte         # Root layout (fonts, global CSS)
│   ├── +page.svelte           # Landing page (public)
│   ├── login/                 # Login page
│   ├── register/              # Registration page
│   └── app/                   # Authenticated app shell
│       ├── +layout.svelte     # Auth guard + AppShell
│       ├── +page.svelte       # Dashboard
│       ├── onboarding/        # 4-step onboarding wizard
│       ├── calibration/       # EVS baseline calibration
│       ├── player/            # Session player (WebSocket + WebAudio)
│       ├── sessions/          # Session list + [id] detail with EVS timeline
│       ├── protocols/         # Protocol browser with search + category filter
│       ├── analytics/         # Analytics dashboard with Canvas charts
│       ├── biometrics/        # Live biometric dashboard (HRV, EEG bands)
│       ├── scpn/              # SCPN 16-layer oscillator visualization
│       ├── billing/           # Subscription plans + membership API
│       └── settings/          # API URL + audio device config
├── lib/
│   ├── api/
│   │   ├── client.ts          # Generic HTTP client (Bearer auth)
│   │   ├── endpoints.ts       # Typed API facade (11 groups)
│   │   └── ws.ts              # WebSocket channel (auto-reconnect)
│   ├── stores/
│   │   ├── auth.svelte.ts     # Auth state (token + user, localStorage)
│   │   ├── session.svelte.ts  # Live playback state (EVS, phase, elapsed)
│   │   ├── protocols.svelte.ts # Protocol list cache
│   │   ├── settings.svelte.ts # User settings (API URL, audio device)
│   │   ├── toast.svelte.ts    # Toast notification queue
│   │   └── onboarding.svelte.ts # Onboarding wizard draft state
│   ├── types/
│   │   ├── api.ts             # Backend type interfaces (15 types)
│   │   └── charts.ts          # Chart component types (DataPoint, BarData)
│   ├── components/
│   │   ├── layout/            # AppShell, Header, Nav, Sidebar
│   │   ├── ui/                # Button, Card, Input, Badge, Spinner, Toast
│   │   ├── auth/              # LoginForm, RegisterForm
│   │   ├── dashboard/         # StatCard, RecentSessions, QuickStart
│   │   ├── player/            # ProtocolPicker, TransportBar, WaveformCanvas,
│   │   │                      # PhaseIndicator, EVSGauge, SessionSummary
│   │   ├── sessions/          # SessionTable, SessionRow, EVSBadge
│   │   ├── biometrics/        # MetricTile, BandChart
│   │   ├── charts/            # LineChart, BarChart, CGPWheel
│   │   └── settings/          # ApiUrlField, AudioOutputPicker
│   ├── audio/
│   │   └── controller.ts      # WebAudio API wrapper (play, pause, volume)
│   └── player/
│       ├── session-controller.svelte.ts  # Session orchestration
│       └── waveform-renderer.ts          # Canvas waveform drawing
├── app.css                    # CSS variables, dark/light themes, breakpoints
└── test/
    └── setup.ts               # Test environment (localStorage clear, mocks)
```

## State Management

All stores use Svelte 5 reactive primitives (`$state`, `$derived`, `$effect`):

| Store | Persistence | Purpose |
|-------|------------|---------|
| `auth` | localStorage | JWT token + user object |
| `session` | in-memory | Live playback state |
| `protocols` | in-memory (cached) | Protocol list |
| `settings` | localStorage | API URL, audio device |
| `toast` | in-memory | Toast notification queue |
| `onboarding` | localStorage | Onboarding wizard draft |

## API Communication

**Base URL:** Configurable via `settings.apiUrl` (default `http://localhost:8000`, env `VITE_API_URL`)

**REST:** Generic `request<T>()` with Bearer auth, JSON content type, typed responses.

**WebSocket:** `WsChannel` class with auto-reconnect (exponential backoff 1s → 16s), handler-based message routing.

**Endpoint Groups (11):**
- `healthApi` — Server health check
- `authApi` — Register, login, me, updatePreferences
- `entrainmentApi` — Protocol lifecycle (start, tick, pause, resume, stop)
- `evsApi` — EVS baseline + scoring
- `sessionsApi` — Session CRUD
- `audioApi` — Binaural audio blob generation
- `scpnApi` — SCPN simulation (init, step, state, audio mapping)
- `onboardingApi` — Goals, contraindications, experience levels, process
- `membershipApi` — Tiers, limits, feature gates
- `biometricsApi` — HRV add/analyze, EEG band powers, peak frequency

## Routing

| Route | Auth | SSR | Purpose |
|-------|------|-----|---------|
| `/` | No | Prerender | Landing page |
| `/login` | No | Prerender | Login form |
| `/register` | No | Prerender | Registration form |
| `/app/*` | Yes | SPA | All authenticated routes (ssr=false) |

Auth guard in `/app/+layout.svelte` checks `auth.isAuthenticated` and redirects to `/login` via `$effect`.

## Theming

CSS variables in `app.css`. Dark theme default, light theme via `data-theme="light"` or `prefers-color-scheme: light`.

Key tokens: `--bg-primary`, `--bg-card`, `--accent-cyan`, `--accent-purple`, `--text-primary`, `--text-secondary`, `--border`.

## Charts

Pure Canvas 2D rendering (no external charting library):

- **LineChart** — Time-series with gradient fill, grid, axis labels, optional dots. Configurable color, height.
- **BarChart** — Vertical bars with CSS height transitions. Auto-scales to max value.
- **CGPWheel** — Planetary position wheel with 7 orbits, 12 zodiac divisions, phase-based positioning.

## Breakpoints

- `768px` — Sidebar collapse, grid→column, hamburger menu
- `480px` — Font reduction, tighter spacing
- Print styles hide nav/buttons

## Testing

- **Unit (Vitest):** 118 tests across 13 files. Stores tested via dynamic import + localStorage clear. API tested via vi.mock.
- **E2E (Playwright):** 24 specs across 4 files. Auth simulated via localStorage injection. Chromium-only.
