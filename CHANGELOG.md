# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/).

## [0.2.0] — 2026-04-19

### Added

- `runtime/breath-audio-link` — breath phase → audio amplitude envelope + beat-frequency hint + depth recommendation
- `runtime/hrv-audio-link` — HRV coherence → audio amplitude / layer richness / coherence zone, EMA-smoothed
- `runtime/audio-visual-link` — analyser FFT → band energies + spectral-centroid hue + brightness + scale + per-chakra activation
- `runtime/closed-loop-audio-bridge` — pure bridge from `simulateRules.resolvedActions` to an `AudioActionAdapter` (deepen / reduce_intensity / pause → setVolume / pause / scene hint)
- Pure runtime kernels for 14 pages: sleep-stats, alert-triage, protocol-planner, transit-harmony, baseline-profile, bridge-health, fed-learning, closed-loop, report-digest, library-filter, profile-completeness, personalization
- Benchmarks: `benchmarks/runtime-modules.bench.ts` (11 kernels) + `benchmarks/audio-generators.bench.ts`
- Full audio pipeline map at `docs/internal/AUDIO_PIPELINE.md`
- Per-module READMEs for every new runtime kernel
- `audioController.getAnalyserFrame()` + `sampleRate` + `fftSize` getters
- CCW workspace shell + dedicated `/atlas`, `/biofeedback`, `/biometric-dashboard`, `/lazarus`, `/multiperson-session`, `/onboarding`, `/settings` top-level routes
- Public legal routes: `/imprint`, `/privacy`, `/terms`
- Platform parity pages: `/app/enterprise`, `/app/developer`, `/app/partners`, `/app/tenant`, `/app/multiperson`

### Changed

- `/app/biometrics` — HRV audio preview card with zone badge, amplitude, richness bar, deepen indicator
- `/app/cymatics` — audio-visual rAF loop drives canvas scale + hue-rotate + brightness + band-energy strip
- `/app/chakra-system` — per-chakra activation bars + dominant-chakra glow
- `/app/breathpacer` — "Drive audio volume" toggle writes setVolume(master × amplitude) per breath tick
- `/app/closedloop-dashboard` — "Audio bridge armed" toggle + "Apply to audio" button + rolling side-effect log
- `/app/player` — scene-layer toggle chips (binaural / isochronic / solfeggio / noise / silence) + live Active-plan observer card
- Split 757-LoC devices runtime monolith into 6 focused modules with a 410-LoC facade

### Fixed

- `AudioFrame.magnitudes` widened to `ArrayLike<number>` so Float32Array / Uint8Array callers type-check under strict tsc
- `applyClosedLoopActions` signature widened from `Record<RuleMetric, …>` to `Record<string, …>` for object-literal callers

### Repository hygiene

- CI trigger expanded to `codex/**`, `wiring/**`, `fix/**`, `feat/**` pushes
- Commit trailer auditor at `tools/check_commit_trailers.py` with historical exemption frozenset
- Preflight harness at `tools/preflight.sh`
- Todo: if any internal docs or coordination logs ever enter git history again,
  scrub them before publication; `docs/internal/` and `.coordination/` are
  meant to stay local-only.

## [0.1.0] — 2026-04-04

### Added

- SvelteKit 2.20 application with Svelte 5, TypeScript 5.7 strict
- 49 authenticated routes across 8 navigation groups (Core, Intelligence, Biometrics, Entrainment, Clinical, Community, Advanced, Account)
- 60 typed API endpoint groups consuming the Fluctara backend
- Tier-gated navigation (Free, Premium, Pro)
- WebSocket integration for real-time entrainment, EVS, and SCPN
- WebAudio API integration for binaural/isochronic playback
- Canvas 2D charts (LineChart, BarChart, CGPWheel)
- 13 component directories (auth, billing, biometrics, charts, dashboard, group, layout, onboarding, player, readiness, sessions, settings, ui)
- CI: svelte-check + build on push/PR
- Dark-first theme with CSS custom properties
- April 2026 feature batch: WebXR 3D mapping, Somatic routing, Global Evolution (federated), Massive Swarm SC simulation, biometric AI coach context
