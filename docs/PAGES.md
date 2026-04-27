# fluctara.com — Legacy Page Reference

Historical reference for selected SvelteKit routes and shared UI components.
This document is intentionally not a complete route inventory.

**Parity note:** route coverage changes faster than this public reference. Use
[`docs/internal/FRONTEND_PARITY_MASTER_PLAN_2026-04-21.md`](./internal/FRONTEND_PARITY_MASTER_PLAN_2026-04-21.md)
for the live audit, route-surface status, and remaining parity work.

**Current coverage status:** the app has more authenticated route surfaces than
the route details below describe. Treat the sections in this file as selected
implementation notes, not as a launch checklist or completeness claim.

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

All protected by auth guard. SPA mode (no SSR). Wrapped in `AppShell`
(sidebar + header + toast container).

The route notes below cover the older documented subset. The parity tracker is
the source of truth for newer surfaces such as alerts, audio lab, AV studio,
brain health, cloud, coherence, developer tools, docs, enterprise, favorites,
hardware, messages, mobile/PWA, monitor, multiperson, natural language,
notifications, privacy, profile transfer, recovery, research collaboration,
smart optimization, studies, sync, tenant operations, voice commands, and
workflows.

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

### `/app/ai` — AI Coach

**Purpose:** Biometric-context-aware AI coaching. Uses `advancedAiApi` and `coachApi` with real-time biometric data from active session.

### `/app/atlas` — Body Atlas

**Purpose:** Interactive body-map visualisation of somatic and biometric data. Uses `atlasApi`.

### `/app/biofeedback` — Biofeedback Dashboard

**Purpose:** Real-time biofeedback display with closed-loop visualisation. Uses `biometricsApi` and `closedLoopApi`.

### `/app/cgm` — Glucose Monitoring

**Purpose:** Continuous glucose monitoring integration (Dexcom G6/G7, FreeStyle Libre). Uses `cgmApi`.

### `/app/cgp` — Cosmogram

**Purpose:** Planetary position wheel with 7 orbits, zodiac divisions, phase-based positioning. Uses `cgpApi`.

### `/app/clinical` — Clinical Outcomes

**Purpose:** PHQ-9, GAD-7, ISI outcome tracking and FHIR R4 export. Uses `clinicalApi`.

### `/app/closedloop-dashboard` — Closed-Loop Control

**Purpose:** Real-time PID feedback dashboard: biometric→audio adaptation, state machine visualisation. Uses `closedLoopApi`.

### `/app/community` — Community Hub

**Purpose:** Protocol sharing, group sessions, social profiles, challenges. Uses `communityApi`.

### `/app/cosmic` — Cosmic Entrainment

**Purpose:** Astrology-based entrainment with sacred geometry. Uses `cosmicApi`.

### `/app/crossmodal` — Cross-Modal Entrainment

**Purpose:** Multi-sensory entrainment combining audio, visual, and haptic channels. Uses `crossmodalApi`.

### `/app/cymatics` — Cymatics Visualisation

**Purpose:** Chladni, Faraday, and Lissajous pattern visualisation. Uses `cymaticsApi`.

### `/app/devices` — Device Management

**Purpose:** 30+ device catalogue, connection management, data streams. Uses `devicesApi`.

### `/app/discoveries` — Discovery Engine

**Purpose:** AI-driven session insights and pattern discovery. Uses `discoveryApi`.

### `/app/education` — Learning Resources

**Purpose:** Educational content about entrainment, SCPN, biometrics. Uses `educationApi`.

### `/app/evs-dashboard` — EVS Dashboard

**Purpose:** Standalone EVS monitoring: baseline, scoring history, grade breakdown. Uses `evsApi` and `evsStandaloneApi`.

### `/app/export` — Data Export

**Purpose:** Export session data, reports, and clinical records (JSON, CSV, PDF). Uses `reportingApi`.

### `/app/federated` — Global Evolution

**Purpose:** Federated learning network dashboard. Privacy-preserving aggregate training. Uses `federatedApi`.

### `/app/fnirs` — fNIRS Dashboard

**Purpose:** Near-infrared spectroscopy signal processing and visualisation. Uses `fnirsApi`.

### `/app/gamification` — Progress & Achievements

**Purpose:** XP, levels, achievements, streaks, leaderboards, skill trees. Uses `gamificationApi`.

### `/app/group` — Group Sessions

**Purpose:** Shared entrainment sessions with synchronised playback. Uses `communityApi`.

### `/app/immersive` — Immersive Entrainment

**Purpose:** Immersive audio environments with spatial scenes. Uses `immersiveApi`.

### `/app/lazarus` — Lazarus Healing Engine

**Purpose:** 16-layer Kuramoto healing engine with targeted frequency protocols. Uses `lazarusApi`.

### `/app/marketplace-browse` — Marketplace

**Purpose:** Plugin marketplace: browse, install, review community protocols and extensions. Uses `marketplaceApi`.

### `/app/personalization` — Personalisation

**Purpose:** User personalisation engine (SCIP protocol), preference learning. Uses `personalizationApi`.

### `/app/predictive` — Predictive Analytics

**Purpose:** Health forecasting, session outcome prediction. Uses `predictiveApi`.

### `/app/presets` — Presets

**Purpose:** Saved protocol configurations and quick-launch presets. Uses `presetsApi`.

### `/app/protocolgen` — Protocol Generator

**Purpose:** Dynamic protocol synthesis from goals, biometrics, and preferences. Uses `protocolGenApi`.

### `/app/reporting` — Reports

**Purpose:** Clinical and session report generation. Uses `reportingApi`.

### `/app/research` — Research Framework

**Purpose:** Study management, research protocols, data collection. Uses `researchApi`.

### `/app/sleep` — Sleep Analysis

**Purpose:** Sleep stage analysis, sleep protocols, circadian tracking. Uses `sleepApi`.

### `/app/somatic` — Somatic Routing

**Purpose:** Somatic routing with haptic feedback SDK and body-map scoring. Uses `somaticApi`.

### `/app/spaceweather` — Space Weather

**Purpose:** Kp index, Schumann resonance, solar wind correlation (experimental). Uses `spaceweatherApi`.

### `/app/ssgf` — SSGF Explorer

**Purpose:** Spectral Sampling Gradient Field: micro/macro cycle engine visualisation. Uses `ssgfApi`.

### `/app/temporal` — Temporal Analysis

**Purpose:** Signal-level temporal analysis: cycle detection, trends, cross-correlation. Uses `temporalApi`.

### `/app/therapy` — Therapy Frameworks

**Purpose:** 6 therapy frameworks: CBT, ACT, DBT, MI, MBCT, SF. Uses `therapyApi`.

### `/app/vibrana` — VIBRANA

**Purpose:** Sacred geometry entrainment patterns with chaos modulation. Uses `vibranaApi`.

### `/app/voice` — Voice AI

**Purpose:** Voice analysis (pitch, jitter, shimmer, HNR) and voice commands. Uses `voiceCommandApi` and `voiceaiApi`.

### `/app/wellness` — Wellness AI

**Purpose:** Wellness recommendations engine. Uses `wellnessApi`.

### `/app/xr` — WebXR

**Purpose:** WebXR/AR/VR immersive entrainment with 3D spatial mapping. Uses `webxrApi`.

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

Sidebar organization is maintained in the application navigation model. The
older grouping below is retained as a historical snapshot and should not be
used as the current link count.

| Group | Tier | Links |
|-------|------|-------|
| **Core** | Free | Dashboard, Player, Sessions, Protocols, EVS, Presets, Learn, Calibration, Get Started |
| **Intelligence** | Premium | Analytics, Predictions, Temporal, Discoveries, Personal, Wellness AI |
| **Biometrics** | Premium/Pro | Biometrics, Biofeedback, Closed-Loop, Devices, fNIRS (Pro), Glucose (Pro) |
| **Entrainment** | Premium/Pro | VIBRANA, Somatic, Cymatics, Cross-Modal (Pro), Cosmic (Pro), Immersive (Pro), Generator (Pro), SSGF (Pro), SCPN (Pro) |
| **Clinical** | Pro | Therapy, Clinical, Sleep, Lazarus, Body Atlas, Reports, Research, Export |
| **Community** | Premium | Community, Marketplace, Group, Progress |
| **Advanced** | Pro | AI Coach, Voice AI, WebXR, Space Weather, Cosmogram |
| **Account** | Free | Billing, Settings |

Active link highlighted. Mobile: hamburger toggle with backdrop overlay.
