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
│   └── app/                   # Authenticated app shell (49 routes)
│       ├── +layout.svelte     # Auth guard + AppShell
│       ├── +page.svelte       # Dashboard
│       ├── ai/                # AI Coach (biometric context)
│       ├── analytics/         # Analytics dashboard with Canvas charts
│       ├── atlas/             # Body Atlas
│       ├── billing/           # Subscription plans + membership API
│       ├── biofeedback/       # Biofeedback dashboard
│       ├── biometrics/        # Live biometric dashboard (HRV, EEG bands)
│       ├── calibration/       # EVS baseline calibration
│       ├── cgm/               # Glucose monitoring (Dexcom, Libre)
│       ├── cgp/               # Cosmogram planetary positions
│       ├── clinical/          # Clinical outcome tracking
│       ├── closedloop-dashboard/ # Closed-loop control dashboard
│       ├── community/         # Community hub
│       ├── cosmic/            # Cosmic entrainment
│       ├── crossmodal/        # Cross-modal entrainment
│       ├── cymatics/          # Cymatics visualisation
│       ├── devices/           # Device management
│       ├── discoveries/       # Discovery engine
│       ├── education/         # Learning resources
│       ├── evs-dashboard/     # EVS standalone dashboard
│       ├── export/            # Data export
│       ├── federated/         # Global Evolution (federated learning)
│       ├── fnirs/             # fNIRS dashboard
│       ├── gamification/      # XP, achievements, streaks
│       ├── group/             # Group sessions
│       ├── immersive/         # Immersive entrainment
│       ├── lazarus/           # Lazarus healing engine
│       ├── marketplace-browse/ # Plugin marketplace
│       ├── onboarding/        # 4-step onboarding wizard
│       ├── personalization/   # Personalisation engine
│       ├── player/            # Session player (WebSocket + WebAudio)
│       ├── predictive/        # Predictive analytics
│       ├── presets/           # Preset management
│       ├── protocolgen/       # Protocol generator
│       ├── protocols/         # Protocol browser with search + category filter
│       ├── reporting/         # Clinical reports
│       ├── research/          # Research framework
│       ├── scpn/              # SCPN 16-layer oscillator + Massive Swarm SC
│       ├── sessions/          # Session list + [id] detail with EVS timeline
│       ├── settings/          # API URL + audio device config
│       ├── sleep/             # Sleep analysis
│       ├── somatic/           # Somatic routing & haptic control
│       ├── spaceweather/      # Space weather dashboard
│       ├── ssgf/              # SSGF spectral sampling
│       ├── temporal/          # Temporal analysis
│       ├── therapy/           # Therapy frameworks
│       ├── vibrana/           # VIBRANA sacred geometry
│       ├── voice/             # Voice AI
│       ├── wellness/          # Wellness AI
│       └── xr/                # WebXR 3D mapping
├── lib/
│   ├── api/
│   │   ├── client.ts          # Generic HTTP client (Bearer auth)
│   │   ├── endpoints.ts       # Typed API facade (60 endpoint groups)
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
│   │   ├── billing/           # Plan cards, payment forms
│   │   ├── biometrics/        # MetricTile, BandChart
│   │   ├── charts/            # LineChart, BarChart, CGPWheel
│   │   ├── dashboard/         # StatCard, RecentSessions, QuickStart
│   │   ├── group/             # Group session components
│   │   ├── onboarding/        # Wizard steps, progress indicator
│   │   ├── player/            # ProtocolPicker, TransportBar, WaveformCanvas,
│   │   │                      # PhaseIndicator, EVSGauge, SessionSummary
│   │   ├── readiness/         # Readiness assessment components
│   │   ├── sessions/          # SessionTable, SessionRow, EVSBadge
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

**Endpoint Groups (60):**

| Group | Purpose |
|-------|---------|
| `healthApi` | Server health check |
| `authApi` | Register, login, me, updatePreferences |
| `entrainmentApi` | Protocol lifecycle (start, tick, pause, resume, stop) |
| `evsApi`, `evsStandaloneApi` | EVS baseline, scoring, standalone dashboard |
| `sessionsApi` | Session CRUD |
| `audioApi` | Binaural audio blob generation |
| `scpnApi` | SCPN simulation (init, step, state, audio mapping) |
| `onboardingApi` | Goals, contraindications, experience levels |
| `membershipApi`, `billingApi` | Tiers, limits, feature gates, payments |
| `biometricsApi` | HRV add/analyze, EEG band powers, peak frequency |
| `analyticsApi` | Session metrics, trends, insights |
| `intelligenceApi` | Recommendations, optimiser, coach |
| `advancedAiApi`, `coachApi` | Biorhythm prediction, AI coaching |
| `devicesApi` | Device catalogue, connection management |
| `protocolsApi`, `protocolGenApi` | Protocol CRUD, dynamic generation |
| `clinicalApi` | PHQ-9, GAD-7, ISI outcomes, FHIR R4 |
| `sleepApi` | Sleep stage analysis |
| `therapyApi` | CBT, ACT, DBT, MI, MBCT, SF frameworks |
| `communityApi`, `gamificationApi` | Social, challenges, XP, leaderboards |
| `marketplaceApi` | Plugins, reviews, collections |
| `researchApi` | Studies, protocols, data collection |
| `privacyApi` | GDPR/HIPAA consent, anonymisation |
| `closedLoopApi` | Closed-loop control dashboard |
| `cymaticsApi` | Cymatics visualisation |
| `ssgfApi` | Spectral sampling gradient field |
| `fnirsApi` | fNIRS signal processing |
| `crossmodalApi` | Cross-modal entrainment |
| `cosmicApi` | Astrology, sacred geometry, CGP |
| `immersiveApi` | Immersive audio environments |
| `temporalApi` | Temporal analysis |
| `predictiveApi` | Health forecasting |
| `reportingApi` | Reports (JSON, CSV, PDF) |
| `personalizationApi` | User personalisation, SCIP |
| `spaceweatherApi` | Kp, Schumann, solar wind |
| `cgpApi`, `cgmApi` | Cosmogram, glucose monitoring |
| `presetsApi` | Preset management |
| `profileApi` | Profile I/O |
| `syncApi` | Data synchronisation |
| `voiceCommandApi`, `voiceaiApi` | Voice commands, voice AI |
| `webxrApi` | WebXR/AR/VR immersive entrainment |
| `somaticApi` | Somatic routing, haptic feedback |
| `federatedApi` | Federated learning, Global Evolution |
| `discoveryApi` | Discovery engine |
| `wellnessApi` | Wellness recommendations |
| `educationApi` | Learning resources |
| `knowledgeApi`, `dataApi` | Knowledge store, data collection |
| `notificationsApi` | Multi-channel notifications |
| `orchestratorApi` | Session orchestration |
| `genusApi` | GENUS classification |
| `atlasApi`, `lazarusApi`, `vibranaApi` | Body atlas, Lazarus healing, VIBRANA |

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

- **Unit (Vitest):** Stores tested via dynamic import + localStorage clear. API tested via vi.mock.
- **E2E (Playwright):** Auth simulated via localStorage injection. Chromium-only.
