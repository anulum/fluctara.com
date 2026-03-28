# fluctara.com — Page Reference

Complete reference for every route in the SvelteKit application.

---

## Public Pages

### `/` — Landing Page

Marketing page with hero section, feature grid, protocol highlights, and CTAs to register/login. Prerendered for SEO.

### `/login` — Login

Email + password form. On success, stores JWT + user in `auth` store and redirects to `/app`. Error display for invalid credentials.

### `/register` — Registration

Email + password + display name form. On success, stores session and redirects to `/app`. Links to login for existing users.

---

## Authenticated Pages (`/app/*`)

All protected by auth guard. SPA mode (no SSR). Wrapped in `AppShell` (sidebar + header + toast container).

### `/app` — Dashboard

**Purpose:** Overview of user activity.

- 3 stat cards: total sessions, average EVS, total time
- Recent sessions list (last 5)
- Quick start CTA to launch the player

### `/app/onboarding` — Onboarding Wizard

**Purpose:** First-run setup flow that configures initial protocol recommendations.

4-step wizard with progress indicator:

| Step | Content | Validation |
|------|---------|-----------|
| 0: Goals | Chip-based goal selection (relax, focus, sleep, meditate, create) | At least 1 goal |
| 1: Profile | Experience level (radio), age (optional number), headphones checkbox | Always valid |
| 2: Safety | Contraindication chips (epilepsy, tinnitus, etc.), terms acceptance | Terms required |
| 3: Result | Completion confirmation, routes to calibration or dashboard | — |

State persisted to localStorage as draft. Submits to `/api/v1/onboarding/process` on step 2 completion. Goals, experience levels, and contraindications fetched from backend on mount (falls back to defaults if API unavailable).

### `/app/calibration` — Baseline Calibration

**Purpose:** Measure resting brain activity for EVS baseline comparison.

4-state flow:

| State | UI | API |
|-------|-----|-----|
| `intro` | Instructions + Begin button | — |
| `measuring` | Animated SVG progress ring (30s), pulse indicator | `evsApi.baselineStart()` |
| `done` | Baseline band power grid, routes to player | `evsApi.baselineFinalize()` |
| `error` | Error message + retry/skip | — |

### `/app/player` — Session Player

**Purpose:** Live entrainment session with real-time audio and EVS scoring.

Components: ProtocolPicker, TransportBar (play/pause/stop), WaveformCanvas (Canvas 2D), PhaseIndicator, EVSGauge (SVG arc), SessionSummary.

WebSocket connections: `/ws/entrainment` (phase updates), `/ws/evs` (EVS snapshots). Audio via WebAudio API.

### `/app/sessions` — Session List

**Purpose:** Browse and manage past sessions.

Paginated list (50 per load). Each row shows protocol, date, duration, EVS grade badge. Click navigates to detail.

### `/app/sessions/[id]` — Session Detail

**Purpose:** Detailed session analysis with EVS timeline.

| Section | Content |
|---------|---------|
| Session Info | Protocol, date, duration, last updated |
| EVS Performance | Grade badge, average, peak, verified %, confidence % |
| EVS Timeline | LineChart of EVS score progression (last 30 snapshots) |
| Session State | Grid of key-value pairs from session state object |

Back link to sessions list. Data from `sessionsApi.get()` + `evsApi.history()`.

### `/app/protocols` — Protocol Browser

**Purpose:** Discover and launch entrainment protocols.

- Search input (filters by name and category)
- Category filter chips (All + dynamic from protocol data)
- Protocol cards: name, category badge, duration, phase count, Start button
- Start routes to `/app/player?protocol={id}`

Data from `entrainmentApi.protocols()`.

### `/app/analytics` — Analytics Dashboard

**Purpose:** Session performance trends and statistics.

| Section | Visualization |
|---------|--------------|
| Summary stats | 5 StatCards: sessions, total time, avg EVS, best EVS, avg duration |
| EVS Trend | LineChart (last 20 scored sessions) |
| Session Duration | LineChart (last 20 sessions, minutes) |
| Protocols Used | BarChart (top 8 protocols by frequency) |
| Sessions by Day | BarChart (7 weekdays) |

Data from `sessionsApi.list(100)`. Empty state when no sessions exist.

### `/app/biometrics` — Biometric Dashboard

**Purpose:** Physiological metrics from HRV analysis and session history.

| Section | Content |
|---------|---------|
| Metric tiles | Heart rate, HRV (RMSSD), LF/HF ratio, SDNN, Avg EVS, session count |
| EEG Band Power | BandChart (Delta, Theta, Alpha, Beta, Gamma) |
| Session Trends | Avg EVS, total sessions, total time, best EVS |
| Connected Devices | Empty state with device pairing CTA |

Data from `biometricsApi.analyzeHrv()` + `sessionsApi.list(50)`. Graceful degradation when API unavailable.

### `/app/scpn` — SCPN Phase Explorer

**Purpose:** Visualize and interact with the 16-layer coupled oscillator network.

| Section | Content |
|---------|---------|
| Oscillator Ring | Canvas 2D: 16 nodes on circle, phase→hue color mapping, coupling lines, center order parameter |
| Controls | Run (auto-step 200ms), Pause, Step +10, Reset |
| State Panel | Order parameter (r), time (t), step count, layer count |
| Audio Mapping | Beat frequency, intensity, spatial angle, theurgic mode |

Data from `scpnApi.init()`, `.step()`, `.state()`, `.audio()`. Auto-reconnects on error with retry button.

### `/app/billing` — Billing & Subscription

**Purpose:** Subscription plan management.

3 plans (Free, Premium, Pro) with feature lists. Current plan highlighted. Upgrade buttons call `membershipApi.checkFeature()`. Payment method and billing history sections (stubs for Stripe integration).

Data enriched from `membershipApi.tiers()` + `limits()`.

### `/app/settings` — Settings

**Purpose:** User preferences.

- API URL configuration (default `http://localhost:8000`)
- Audio output device selector

---

## Components

### Chart Components (`lib/components/charts/`)

| Component | Type | Description |
|-----------|------|------------|
| `LineChart` | Canvas 2D | Time-series line with gradient fill, grid, axis labels, dots. Props: `data: DataPoint[]`, `color`, `height`, `yLabel`, `showDots`. |
| `BarChart` | CSS | Vertical bars with height transition. Props: `data: BarData[]`, `height`, `defaultColor`. |
| `CGPWheel` | Canvas 2D | Planetary position wheel. 7 planets (Sun→Saturn), 12 zodiac divisions, day-of-year positioning. Props: `size`. |

### UI Primitives (`lib/components/ui/`)

| Component | Props |
|-----------|-------|
| `Button` | `variant` (primary/secondary/ghost/danger), `size` (sm/md/lg), `loading`, `disabled` |
| `Card` | `hover` (optional hover effect) |
| `Input` | `label`, `value`, `type`, `required`, `placeholder` |
| `Badge` | children slot |
| `Spinner` | `size` (pixels) |
| `Toast` | Renders from `toasts` store, auto-dismiss |

---

## Navigation

Sidebar links (in order):

1. Dashboard (`/app`)
2. Get Started (`/app/onboarding`)
3. Calibration (`/app/calibration`)
4. Player (`/app/player`)
5. Sessions (`/app/sessions`)
6. Protocols (`/app/protocols`)
7. Analytics (`/app/analytics`)
8. Biometrics (`/app/biometrics`)
9. SCPN Explorer (`/app/scpn`)
10. Billing (`/app/billing`)
11. Settings (`/app/settings`)

Active link highlighted. Mobile: hamburger toggle with backdrop overlay.
