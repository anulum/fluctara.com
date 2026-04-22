# Frontend Parity Master Plan

**Project:** `fluctara.com`
**Date:** 2026-04-21
**Status:** Canonical frontend parity tracker

This document is the follow-up tracker to the backend parity plan. It is
meant to be the single place future agents use to understand what is already
present in `main`, what is only partially wired, what is still missing, and
what must be cleaned up only after parity is complete.

Related deployment reference:
- [`docs/internal/FLUCTARA_DEPLOYMENT_MAP.md`](./FLUCTARA_DEPLOYMENT_MAP.md)

## Order Of Work

1. Frontend parity
2. Backend/frontend cross-wiring
3. Naming and architecture cleanup

Do not start cleanup before the parity surface is fully present. The goal is
to preserve the CCW material first, then simplify the house.

## Current Baseline

- `src/routes/app` currently contains `83` route surfaces.
- `docs/PAGES.md` only describes `52` pages and is therefore stale.
- The legacy CCW Standalone tree contains a large UI and runtime surface under
  `ccw_application/`, especially `static/js/` and the route-supporting Python
  modules.

## Status Legend

- `DONE` means the surface exists on `main` and has an obvious runtime or UI
  implementation path.
- `IN_PROGRESS` means the surface exists but needs deeper wiring, clearer
  ownership, or API/runtime cross-links.
- `TODO` means the surface is missing, only lives in legacy CCW Standalone, or
  is documented too vaguely to trust without a fresh audit.
- `BLOCKED` means a real dependency is missing and the work should still be
  tracked explicitly.

## Already Strong On Main

These are the front-end surfaces that already have concrete implementation
paths and should usually be treated as cross-wiring or polishing work rather
than fresh feature creation:

- `/app/player`
- `/app/audio`
- `/app/av-studio`
- `/app/immersive`
- `/app/breathpacer`
- `/app/biometrics`
- `/app/biofeedback`
- `/app/closedloop-dashboard`
- `/app/cgp`
- `/app/cosmic`
- `/app/temporal`
- `/app/vibrana`
- `/app/xr`
- `/app/cymatics`
- `/app/ssgf`
- `/app/scpn`
- `/app/analytics`
- `/app/protocols`
- `/app/discoveries`
- `/app/export`
- `/app/sessions`
- `/app/onboarding`
- `/app/calibration`
- `/app/devices`
- `/app/cgm`
- `/app/clinical`
- `/app/community`
- `/app/group`
- `/app/presets`
- `/app/protocolgen`
- `/app/personalization`
- `/app/settings`
- `/app/billing`
- `/app/therapy`
- `/app/wellness`
- `/app/spaceweather`
- `/app/lazarus`
- `/app/reporting`
- `/app/research`
- `/app/sleep`
- `/app/fnirs`
- `/app/gamification`
- `/app/federated`
- `/app/voice`
- `/app/atlas`
- `/app/crossmodal`
- `/app/education`

These still need review for cross-wiring completeness, but they are not empty
shells.

## Undocumented App Surfaces

These routes exist in code but are not covered by the current `PAGES.md`
reference. They are the first documentation and audit batch:

- `/app/ai-gen`
- `/app/alerts`
- `/app/brain-health`
- `/app/cloud`
- `/app/developer`
- `/app/enterprise`
- `/app/favorites`
- `/app/hardware`
- `/app/messages`
- `/app/mobile-pwa`
- `/app/monitor`
- `/app/natural-language`
- `/app/notifications`
- `/app/partners`
- `/app/privacy`
- `/app/profile`
- `/app/profile-transfer`
- `/app/recovery`
- `/app/research-collab`
- `/app/smart`
- `/app/studies`
- `/app/sync`
- `/app/tenant`
- `/app/voice-commands`
- `/app/workflows`

These need a route-by-route decision: keep, deepen, merge, or retire.

## Legacy CCW Standalone Integration Map

The CCW Standalone tree is large, so the useful way to track it is by feature
family rather than by artifact or generated file.

### Audio, Session, And Closed-Loop

Legacy anchors:

- `ccw_application/static/js/audio-synthesis.js`
- `ccw_application/static/js/audio-session-bridge.js`
- `ccw_application/static/js/audio-narration.js`
- `ccw_application/static/js/closed-loop-client.js`
- `ccw_application/static/js/closed-loop-visualization.js`
- `ccw_application/biometric_audio_loop.py`
- `ccw_application/biometric_closed_loop.py`
- `ccw_application/closed_loop_orchestrator.py`
- `ccw_application/session_workflows.py`

Modern targets:

- `/app/player`
- `/app/audio`
- `/app/biofeedback`
- `/app/closedloop-dashboard`
- `/app/breathpacer`
- `/app/immersive`

Next step:

- Audit whether each page has the corresponding runtime controller, not just
  the visible shell.

### Biometrics And Devices

Legacy anchors:

- `ccw_application/static/js/biometric-integration.js`
- `ccw_application/static/js/device-manager-panel.js`
- `ccw_application/static/js/unified-device-dashboard.js`
- `ccw_application/ble_device_manager.py`
- `ccw_application/unified_device_manager.py`
- `ccw_application/unified_device_layer.py`
- `ccw_application/unified_biometric_pipeline.py`
- `ccw_application/hrv_integration.py`
- `ccw_application/apple_watch_hrv.py`
- `ccw_application/huawei_health.py`
- `ccw_application/garmin_connect.py`
- `ccw_application/samsung_health_integration.py`
- `ccw_application/dexcom_share.py`

Modern targets:

- `/app/biometrics`
- `/app/devices`
- `/app/hardware`
- `/app/monitor`
- `/app/cgm`
- `/app/fnirs`
- `/app/sleep`

Next step:

- Verify every hardware or data-source screen has a live API or store
  connection and not a hard-coded demo path.

### AI, Coaching, And Insight

Legacy anchors:

- `ccw_application/static/js/ai-coach.js`
- `ccw_application/static/js/ai-brain-coach-panel.js`
- `ccw_application/ai_coach_api.py`
- `ccw_application/ai_brain_coach_engine.py`
- `ccw_application/advanced_ai_engine.py`
- `ccw_application/ai_therapeutic_engine.py`
- `ccw_application/ai_session_predictor.py`
- `ccw_application/rag_knowledge_api.py`
- `ccw_application/predictive_correlation_engine.py`
- `ccw_application/progress_analytics.py`
- `ccw_application/population_analytics.py`

Modern targets:

- `/app/ai`
- `/app/ai-gen`
- `/app/brain-health`
- `/app/natural-language`
- `/app/predictive`
- `/app/discoveries`
- `/app/wellness`

Next step:

- Distinguish "coach", "generator", "insight", and "knowledge browser"
  surfaces so the routes are not all forced into one oversized page.

### CGP, Temporal, Cosmic, And Spatial Systems

Legacy anchors:

- `ccw_application/cgp_*`
- `ccw_application/static/js/babylon-temporal-dashboard.js`
- `ccw_application/static/js/phase42-webxr-panel.js`
- `ccw_application/static/js/webxr-integration.js`
- `ccw_application/static/js/webxr-mode-dashboard.js`
- `ccw_application/static/js/theta-gamma-coupling-viz.js`
- `ccw_application/static/js/vibrana-geometry.js`
- `ccw_application/static/js/vibrana-controller.js`
- `ccw_application/space_weather_api.py`
- `ccw_application/space_weather_hrv_correlation.py`
- `ccw_application/temporal_pattern_intelligence.py`
- `ccw_application/babylon_temporal_system.py`

Modern targets:

- `/app/cgp`
- `/app/cosmic`
- `/app/temporal`
- `/app/vibrana`
- `/app/xr`
- `/app/spaceweather`
- `/app/ssgf`
- `/app/scpn`

Next step:

- Keep the geometry and temporal viewers distinct from the policy and
  calibration screens so the UI stays navigable.

### Social, Collaboration, And Sync

Legacy anchors:

- `ccw_application/static/js/multiperson-session-ui.js`
- `ccw_application/static/multiperson-session.html`
- `ccw_application/static/js/cloud-sync-panel.js`
- `ccw_application/static/js/offline-sync.js`
- `ccw_application/static/js/session-recorder.js`
- `ccw_application/profile_export_import.py`
- `ccw_application/session_context_manager.py`
- `ccw_application/session_analytics.py`
- `ccw_application/session_predictor.py`
- `ccw_application/membership_engine.py`

Modern targets:

- `/app/community`
- `/app/group`
- `/app/multiperson`
- `/app/messages`
- `/app/sync`
- `/app/cloud`
- `/app/profile`
- `/app/profile-transfer`
- `/app/recovery`
- `/app/research-collab`
- `/app/studies`
- `/app/favorites`

Next step:

- Decide which surfaces are truly social collaboration and which are just
  account or session-management views.

### Reports, Protocols, And Productivity

Legacy anchors:

- `ccw_application/adaptive_protocol_engine.py`
- `ccw_application/ai_protocol_optimizer.py`
- `ccw_application/protocol_templates.py`
- `ccw_application/static/js/protocol-templates-ui.js`
- `ccw_application/static/js/multi-protocol-panel.js`
- `ccw_application/static/js/analytics-dashboard.js`
- `ccw_application/static/js/phase46-analytics-panel.js`
- `ccw_application/phase46_analytics_insights.py`
- `ccw_application/profile_export_import.py`
- `ccw_application/static/js/research-protocol.js`

Modern targets:

- `/app/protocols`
- `/app/protocolgen`
- `/app/presets`
- `/app/analytics`
- `/app/export`
- `/app/reporting`
- `/app/research`
- `/app/gamification`
- `/app/education`
- `/app/workflows`

Next step:

- Audit whether report/export screens are real data surfaces or just wrappers
  around download helpers.

## First Follow-Up Batches

If work starts from this tracker, the safest order is:

1. Update `docs/PAGES.md` so it points to this tracker instead of pretending
   it is complete.
2. Audit the undocumented route surfaces one by one.
3. Deepen the already-present but thin screens.
4. Wire cross-surface flows so backend, runtime, and UI share the same state.
5. Only after that, normalize route names and retire compatibility aliases.

## Priority Todo Queue

This is the practical execution order. Future work should mark these items
`DONE`, `IN_PROGRESS`, or `BLOCKED` here as implementation progresses.

### P0: Cross-Wiring And Deepening

These routes already exist and should be brought to a coherent backend/runtime
state before more net-new shells are added:

- `/app/player`
- `/app/audio`
- `/app/biofeedback`
- `/app/closedloop-dashboard`
- `/app/biometrics`
- `/app/devices`
- `/app/cgp`
- `/app/temporal`
- `/app/vibrana`
- `/app/xr`
- `/app/scpn`
- `/app/spaceweather`
- `/app/alerts`
- `/app/recovery`
- `/app/atlas`
- `/app/chakra-system`
- `/app/somatic`
- `/app/monitor`
- `/app/cloud`
- `/app/profile`
- `/app/profile-transfer`
- `/app/sync`
- `/app/messages`
- `/app/notifications`
- `/app/brain-health`

Initial audit note:

- `player`, `audio`, `biofeedback`, `closedloop-dashboard`, `biometrics`,
  `devices`, `sync`, `profile`, `profile-transfer` already have real API and
  runtime connections in the page code.
- `messages`, `notifications`, `cloud`, `monitor`, and `brain-health` also
  have concrete endpoint/store usage and should be treated as wired surfaces,
  not blank placeholders.
- `biometrics` now applies its HRV→audio modulation into the shared audio
  runtime while the coupling toggle is enabled; the panel is now a live
  crosswire rather than a preview-only mock.
- `biofeedback` now routes resolved closed-loop actions into the shared audio
  runtime when the bridge is armed; the page is now a live closed-loop bridge
  instead of telemetry-only inspection.
- The remaining work on this batch is depth and integration consistency, not
  route creation.

Second audit note:

- `cgp`, `temporal`, `vibrana`, `xr`, `scpn`, and `spaceweather` also have
  real backend/runtime linkage and should be handled as deepen-and-integrate
  surfaces.
- `cgp` already links `cgpApi`, `cosmicApi`, `entrainmentApi`, and runtime
  harmony helpers.
- `temporal` already links to `temporalApi` plus direct API endpoints for
  ingest/trend/cycles/correlate.
- `vibrana` already links to `vibranaApi` and the audio controller.
- `xr` already links to `webxrApi` and session/room creation.
- `scpn` already links to `scpnApi` plus knowledge search and sync.
- `spaceweather` already links to `spaceweatherApi` and live recommendations.

Third audit note:

- `alerts`, `recovery`, `monitor`, and `spaceweather` are cross-system
  control surfaces with live runtime/API connections.
- `atlas`, `chakra-system`, `biofeedback`, `biometrics`, and `somatic` are a
  coupled body-mapping family with live audio/device/runtime integration.
- The remaining work on this family is naming and navigation consolidation,
  not route creation.
- The cosmic / geometry / protocol surfaces now share a centralized manifest
  across `/app/protocols`, `/app/cosmic`, `/app/cgp`, `/app/crossmodal`,
  `/app/cymatics`, `/app/av-studio`, `/app/xr`, `/app/vibrana`,
  `/app/atlas`, `/app/biofeedback`, `/app/fnirs`, `/app/somatic`,
  `/app/clinical`, `/app/brain-health`, and `/app/chakra-system`.
- The protocols launcher also uses a dedicated action strip across
  `/app/smart`, `/app/protocolgen`, `/app/studies`, `/app/therapy`, and
  `/app/biometrics`.
- The remaining work on these launchers is page-specific polish and deeper
  runtime refinement, not route creation.

Fourth audit note:

- `settings` no longer carries a hardcoded "Manage subscription" link in the
  tier card. Billing is already exposed through the shared settings/platform
  launcher families, so that CTA was redundant rather than a missing surface.
- `reporting` no longer carries a hardcoded Billing shortcut. That surface is
  also covered by the shared launcher families, so the one-off link was
  redundant rather than parity debt.
- `analytics` no longer carries a hardcoded Billing shortcut. Billing is
  already exposed through the shared launcher families, so the page-local link
  was redundant rather than a missing surface.
- `smart` no longer carries a hardcoded Billing shortcut. Billing is already
  exposed through the shared launcher families, so the page-local link was
  redundant rather than a missing surface.
- `docs` no longer carries a hardcoded Settings shortcut in the hero actions.
  Settings is already exposed through the shared docs hub launcher family, so
  the page-local link was redundant rather than a missing surface.
- `analytics` no longer repeats `Profile` and `Settings` in its lower action
  strip. Those actions already exist in the upper strip, so the duplicates were
  visual noise rather than parity debt.
- `ai` no longer repeats `Profile` and `Settings` in its header actions. Those
  surfaces already exist in the shared launcher families, so the duplicates
  were visual noise rather than parity debt.
- `marketplace-browse` no longer repeats `Settings` and `Profile` in its header
  actions. Those surfaces already exist in the shared platform family, so the
  duplicates were visual noise rather than parity debt.
- `favorites` no longer repeats `Protocols` and `Player` in its hero actions.
  Those launchers already appear in the shared favorites family context, so the
  extra buttons were visual noise rather than parity debt.
- `research` no longer repeats `Studies`, `Session Export`, and `Cloud Suite`
  before its shared research family list. Those surfaces already appear in the
  shared family context, so the extra buttons were visual noise rather than
  parity debt.
- `sessions` no longer repeats `Workflows`, `Audio Lab`, `Brain Health`,
  `Export`, `Community`, `Research Collab`, `Messages`, or `Group` in the
  header actions. Those surfaces already appear in the shared session hub
  family, so the extra buttons were visual noise rather than parity debt.
- `gamification` no longer repeats `Community` before its shared engagement
  family list. That surface already appears in the shared family context, so
  the extra button was visual noise rather than parity debt.
- `brain-health` no longer repeats `Sessions` in the recent-sessions action
  strip. That surface already appears in the shared health insight family, so
  the extra button was visual noise rather than parity debt.
- `clinical` no longer repeats `Cloud Suite` in the header actions. That
  surface already appears in the shared platform family, so the extra button
  was visual noise rather than parity debt.
- `education` no longer repeats `Studies`, `Research`, `Protocols`, `AI Coach`,
  `Gamification`, and `Docs` in its hero strip. Those surfaces already appear
  in the shared family context, so the extra buttons were visual noise rather
  than parity debt.
- `ai-gen` no longer repeats `Open Protocol Generator` and `Open Smart` in its
  action panels. Those surfaces already appear in the shared intelligence
  workflow family, so the extra buttons were visual noise rather than parity
  debt.
- `evs-dashboard` no longer carries a hand-maintained shortcut strip. Its
  navigation now comes from the shared monitoring family, so the page-local
  button list was redundant rather than parity debt.
- `analytics` no longer repeats `Reporting`, `Brain Health`, and
  `Personalisation` in its lower action strip. Those surfaces already appear in
  the upper strip, so the duplicates were visual noise rather than parity debt.
- `analytics` no longer carries a separate `AI Coach` / `Wellness AI` header
  action strip. Those surfaces are already part of the shared analytics hub
  family, so the separate row was visual noise rather than parity debt.
- `cgm` no longer carries a page-local row for `Wellness AI`, `Predictive
  Health`, and `Therapy`. Those surfaces are already part of the shared CGM
  family, so the separate row was visual noise rather than parity debt.
- `biofeedback` no longer carries a page-local row for `Biometrics`,
  `Monitor`, `Breath Pacer`, `Therapy`, `Cross-Modal`, `CGM`, `Calibration`,
  `EVS Dashboard`, and `Closed-Loop`. Those surfaces are already part of the
  shared biofeedback family, so the separate row was visual noise rather than
  parity debt.
- `temporal` no longer repeats `Sleep & Dreams` and `Space Weather` in its
  header actions. Those surfaces already appear in the shared voice and
  forecasting family, so the extra buttons were visual noise rather than
  parity debt.
- `smart` no longer repeats `Open AI coach`, `Open AI generator`, and `Open
  wellness` in its hero actions. Those surfaces already appear in the shared
  intelligence workflow family, so the extra buttons were visual noise rather
  than parity debt.
- `fnirs` no longer repeats `Open Biometrics` in its top actions. That
  surface already appears in the shared body-map family, so the extra button
  was visual noise rather than parity debt.
- `studies` no longer carries a separate hero action strip for `Open research`
  and `Open reports`. Those surfaces already appear in the shared research
  family context, so the extra buttons were visual noise rather than parity
  debt.
- `profile-transfer` no longer carries a separate hero action strip for
  `Open profile`, `Open privacy`, and `Open cloud suite`. Those surfaces
  already appear in the shared profile-transfer family context, so the extra
  buttons were visual noise rather than parity debt.
- `reporting` no longer repeats `Open Sessions` and `Open Settings` in its
  quick-links strip. Those surfaces already appear in the shared family
  context, so the extra buttons were visual noise rather than parity debt.
- `group` no longer repeats `Open Community` before its shared family list.
  That surface already appears in the shared social/collaboration family
  context, so the extra button was visual noise rather than parity debt.
- `multiperson` no longer repeats `Community` before its shared social family
  list. That surface already appears in the shared social/collaboration family
  context, so the extra button was visual noise rather than parity debt.
- `federated` no longer repeats `Research Collab` before its shared family
  list. That surface already appears in the shared collaboration family
  context, so the extra button was visual noise rather than parity debt.
- `messages` no longer repeats `Open notification center` in the message
  detail action row. That surface already appears in the shared notification
  family, so the extra button was visual noise rather than parity debt.
- `research-collab` no longer repeats `Open Sessions` in its quick-links strip.
  That surface already appears in the shared session family, so the extra
  button was visual noise rather than parity debt.
- `smart` no longer repeats `Profile` and `Settings` in its hero launcher row.
  Those surfaces already appear in the shared platform family, so the extra
  buttons were visual noise rather than parity debt.
- `analytics` no longer repeats `Profile` and `Settings` in its upper
  quick-links row. Those surfaces already appear in the shared platform family,
  so the extra buttons were visual noise rather than parity debt.
- `discoveries` now uses the shared research family list instead of manually
  repeating `Research` and `Studies` buttons. Those surfaces already appear in
  the shared family context, so the manual row was visual noise rather than
  parity debt.
- `vibrana` now uses the shared `vibranaFamilyLinks` manifest alone in its top
  row. The explicit `SSGF`, `Cymatics`, `Developer`, `Docs`, and `Gamification`
  buttons were duplicate shortcuts already covered by the shared family.
- `xr` now uses the shared `experienceFamilyLinks` manifest for `SSGF` and
  `Immersive`. The remaining `Developer`, `Docs`, and `Gamification` buttons
  are distinct surfaces and stay as explicit launchers for now.
- `av-studio` no longer repeats `Open immersive` in its hero action row. The
  `Immersive` surface already appears in the shared experience family row, so
  the extra button was visual noise rather than parity debt.

### P1: Route Surface Audit

These routes are present but still need a route-by-route decision about
whether to deepen, merge, or retire:

- `/app/ai-gen`
- `/app/alerts`
- `/app/developer`
- `/app/enterprise`
- `/app/favorites`
- `/app/hardware`
- `/app/mobile-pwa`
- `/app/natural-language`
- `/app/partners`
- `/app/privacy`
- `/app/recovery`
- `/app/research-collab`
- `/app/smart`
- `/app/studies`
- `/app/tenant`
- `/app/voice-commands`
- `/app/workflows`

Initial audit note:

- `ai-gen`, `alerts`, `developer`, `enterprise`, `favorites`, `hardware`,
  `mobile-pwa`, `natural-language`, `partners`, and `privacy` are active,
  wired product surfaces.
- `recovery`, `research-collab`, `smart`, `studies`, `tenant`, and
  `workflows` are also active surfaces, but they still need naming and
  ownership cleanup after parity.
- `alerts`, `hardware`, and `mobile-pwa` are especially compatibility-heavy
  and should be treated as integration hubs rather than isolated pages.

Second audit note:

- `recovery`, `research-collab`, `smart`, `studies`, `tenant`,
  `voice-commands`, and `workflows` are also active wired surfaces.
- `recovery` is the cross-system failure and fallback control room.
- `research-collab` is a substantive collaboration workspace, not a stub.
- `smart` is a live optimisation hub that already talks to intelligence and
  advanced AI endpoints.
- `studies` is a live study-management surface backed by research data.
- `tenant` is a live multi-tenant operations console.
- `voice-commands` is a real command orchestration page.
- `workflows` is a fully-fledged session orchestration page, not a placeholder.

Third audit note:

- `community`, `group`, `enterprise`, `partners`, and `federated` are also
  already wired product surfaces.
- They sit in the same collaboration / business / sync envelope as
  `multiperson`, `messages`, `notifications`, `cloud`, `profile`, and
  `privacy`.
- The remaining work there is vocabulary and navigation consolidation, not
  route creation.

Fourth audit note:

- `protocols`, `protocolgen`, `presets`, `export`, `reporting`, `research`,
  `studies`, and `workflows` are already wired product surfaces.
- `protocols` is a launcher and catalog surface, not a missing feature.
- `reporting` and `export` are live data surfaces backed by digest and
  export APIs.
- `research` and `studies` are real study-management and analysis surfaces.
- The remaining work there is naming, ownership, and navigation
  consolidation, not route creation.

Fifth audit note:

- `voice` and `voice-commands` are already wired command and voice-analysis
  surfaces.
- `voice` is the biomarker / twin / soundscape hub.
- `voice-commands` is the command orchestration hub.
- The remaining work there is naming and navigation consolidation, not route
  creation.

Sixth audit note:

- `wellness`, `predictive`, `temporal`, `monitor`, `sleep`, `breathpacer`,
  `reporting`, and `spaceweather` are already wired forecasting and
  regulation surfaces.
- They now share a common navigation manifest with the voice and command
  family so the cross-links stay aligned across the four related pages.
- The remaining work there is deeper cross-wiring and vocabulary cleanup, not
  route creation.

Seventh audit note:

- `research`, `studies`, `research-collab`, `reporting`, `export`, `sessions`,
  `community`, `enterprise`, `gamification`, `education`, `discoveries`,
  `favorites`, and `cloud` are already wired collaboration and research
  surfaces.
- `protocolgen`, `protocols`, `presets`, `ai`, `ai-gen`, `smart`, `studies`,
  `therapy`, `biometrics`, `marketplace-browse`, and `docs` are already wired
  protocol planning surfaces.
- The remaining work in those families is shared navigation refinement and
  deeper runtime cross-wiring, not route creation.

Eighth audit note:

- `atlas`, `cgp`, `biometrics`, `biofeedback`, `fnirs`, `somatic`,
  `vibrana`, `crossmodal`, `lazarus`, `clinical`, `brain-health`, and
  `chakra-system` are already wired body-mapping and physiology surfaces.
- Those pages now share a centralized manifest so the body-centric launchers
  stay aligned across the atlas, imaging, haptic, and spectroscopy views.
- The remaining work there is finer-grained page-specific polish, not route
  creation.

Ninth audit note:

- `billing`, `enterprise`, `partners`, `community`, `marketplace-browse`,
  `developer`, `tenant`, and `mobile-pwa` are already wired platform and
  business surfaces.
- Those pages now share a centralized manifest so the enterprise, partner,
  marketplace, and device-management launchers all point to the same product
  envelope.
- The remaining work there is page-specific polish and navigation symmetry,
  not route creation.

Tenth audit note:

- `xr`, `immersive`, `breathpacer`, `sleep`, and `coherence` are already
  wired experience and ritual surfaces.
- Those pages now share a centralized manifest so the immersive, breath,
  sleep, and coherence launchers stay aligned.
- The remaining work there is isolated page-specific polish, not route
  creation.

Eleventh audit note:

- `personalization` and `reporting` are already wired account and insight
  surfaces.
- Those pages now share a centralized manifest so profile, settings,
  wellness, research, study, and reporting launchers stay aligned.
- The remaining work there is page-specific polish and deeper runtime
  refinement, not route creation.

Twelfth audit note:

- `onboarding`, `presets`, `group`, `federated`, and `lazarus` are already
  wired session-orchestration surfaces.
- Those pages now share a centralized manifest so onboarding, preset,
  collaboration, federated, and synchronisation launchers stay aligned.
- `lazarus` no longer repeats `Open SCPN` or `Open EVS Dashboard` in the top
  action row because those destinations already live in the shared session
  orchestration family.
- The remaining work there is page-specific polish and deeper runtime
  refinement, not route creation.

Thirteenth audit note:

- `voice` and `voice-commands` are already wired command and voice-analysis
  surfaces.
- Those pages now share a centralized manifest so the command, wake-word, and
  voice-analysis launchers stay aligned.
- The remaining work there is page-specific polish and deeper runtime
  refinement, not route creation.

Fourteenth audit note:

- `gamification` is already a wired engagement and progress surface.
- That page now shares a centralized manifest so the developer, enterprise,
  settings, profile, community, research, and session launchers stay aligned.
- The remaining work there is page-specific polish and deeper runtime
  refinement, not route creation.

Fifteenth audit note:

- `vibrana` is already a wired sacred-geometry and resonance surface.
- That page now shares a centralized manifest so the cosmogram, cosmic,
  cross-modal, body atlas, somatic, XR, player, SSGF, cymatics, developer,
  docs, and gamification launchers stay aligned.
- The remaining work there is page-specific polish and deeper runtime
  refinement, not route creation.

Sixteenth audit note:

- `docs` is already a wired module-map and launcher surface.
- That page now shares a centralized manifest so the settings, profile
  transfer, mobile app, privacy, voice commands, natural language, cloud,
  onboarding, tenant, body atlas, clinical, somatic, alerts, breath pacer,
  monitor, favourites, protocols, player, research, devices, biometrics,
  developer, gamification, XR, VIBRANA, and SSGF launchers stay aligned.
- The remaining work there is page-specific polish and deeper runtime
  refinement, not route creation.

Seventeenth audit note:

- `audio` is already a wired audio-lab surface.
- That page now shares a centralized manifest so the player, atlas, AV
  studio, immersive, Cross-Modal, SCPN, and VIBRANA launchers stay aligned.
- `audio` no longer repeats `Open Player` in the playback summary because the
  player link already lives in the shared audio family.
- `player` no longer repeats `Open Voice Commands` in the voice panel because
  that destination already lives in the shared voice-support family.
- The remaining work there is page-specific polish and deeper runtime
  refinement, not route creation.

Eighteenth audit note:

- `ai`, `ai-gen`, `natural-language`, `smart`, `protocolgen`, `protocols`,
  `presets`, `therapy`, `biometrics`, `reporting`, `research`, `studies`,
  `personalization`, `wellness`, `player`, `discoveries`, `favorites`, and
  `docs` are already wired intelligence and workflow surfaces.
- Those pages now share a centralized manifest so the AI, language, smart,
  protocol, and workflow launchers stay aligned across the shared product
  envelope.
- The remaining work there is page-specific polish and deeper runtime
  refinement, not route creation.

Nineteenth audit note:

- `settings` is already a wired account and configuration surface.
- That page now shares a centralized manifest so profile, profile transfer,
  analytics, reporting, personalisation, smart, mobile app, sync, notifications,
  cloud, privacy, onboarding, tenant, messages, community, group, sessions,
  export, and billing launchers stay aligned.
- The remaining work there is page-specific polish and deeper runtime
  refinement, not route creation.

Twentieth audit note:

- `alerts`, `monitor`, and `spaceweather` are already wired response-control
  surfaces.
- Those pages now share a centralized manifest so alerts, notifications,
  messages, monitor, recovery, space weather, clinical, CGM, closed-loop,
  breath pacer, sleep, temporal, coherence, predictive, body atlas,
  personalisation, learning, discoveries, and favourites launchers stay
  aligned.
- The remaining work there is page-specific polish and deeper runtime
  refinement, not route creation.

### Twenty-first audit note:

- `messages`, `notifications`, `alerts`, `sync`, `cloud`, `profile`,
  `privacy`, `enterprise`, `partners`, `community`, `group`,
  `research-collab`, and `sessions` now share a single collaboration and
  messaging manifest.
- The messages page no longer carries an ad hoc alert shortcut; its header and
  related shortcuts now flow through the shared manifest, while the
  notification preference controls remain in the page body.
- The remaining work there is page-specific polish and any last local-list
  cleanup in adjacent collaboration surfaces.

### Twenty-second audit note:

- The profile hub now uses a shared action family for its top-level account
  jump buttons.
- `settings`, `personalization`, `analytics`, `profile-transfer`, and
  `privacy` no longer need page-local link markup in the profile header.
- The remaining work there is page-specific polish and any last adjacent
  account-surface consolidation.

### Twenty-third audit note:

- `community`, `group`, `multiperson`, `messages`, `sessions`, `sync`,
  `cloud`, `profile`, `privacy`, and `research-collab` now share a common
  social collaboration manifest.
- `community` and `multiperson` no longer carry separate one-off launcher
  strips; their navigation flows through the shared family.
- The remaining work there is any last page-specific polish in adjacent
  collaboration and session-management views.

### Twenty-fourth audit note:

- `recovery` now uses a dedicated recovery shortcut family for `coherence`,
  `clinical`, `sessions`, and `docs`.
- The recovery page no longer carries those launchers as hardcoded buttons in
  the page body.
- The remaining work there is page-specific recovery logic and any adjacent
  operational polishing.

### Twenty-fifth audit note:

- `cloud` no longer carries a redundant page-local mobile-app shortcut.
- The cloud page now relies on the shared `cloud` family for that navigation
  path, so the launcher set stays consolidated.
- The remaining work there is page-specific cloud-suite polish and any
  account/sync refinement.

### Twenty-sixth audit note:

- `notifications` now uses a dedicated notification action family for the
  `Message prefs`, `Alerts`, and `Sync` shortcuts in the metrics area.
- The notifications page no longer carries those three links as hardcoded
  action buttons.
- The remaining work there is page-specific notification policy polish and
  delivery-rule refinement.

### Twenty-seventh audit note:

- `developer`, `enterprise`, and `partners` now rely on shared launcher
  families for their page-local shortcut strips.
- `developer` now uses the shared developer portal family, which combines the
  platform launcher set with the developer-specific `Clinical`, `WebXR`,
  `VIBRANA`, and `SSGF` links.
- `enterprise` now pulls its research and reporting launchers from the shared
  research family, while `partners` no longer carries a redundant
  `Open Enterprise` shortcut.
- `settings` now renders its launcher family only once at the top of the page;
  the duplicate header strip has been removed.
- `brain-health` now uses a shared brain-health family for both the health and
  monitoring launcher sets instead of stitching them together inline.
- `recovery` now uses a shared recovery-operations family instead of rendering
  the operational and recovery launcher sets as separate strips.
- `profile` now uses a shared profile hub family instead of rendering the
  profile and action strips separately.
- The remaining work there is page-specific business and partner polish, not
  route creation.

### P2: Legacy-Only Feature Families

These still come primarily from the CCW Standalone feature vocabulary and
need a careful mapping to `fluctara.com` before parity is considered stable:

- AI coach / AI generator
- body atlas / somatic maps
- multiperson session collaboration
- learning / education / research collaboration
- alerts and recovery flows
- workflow automation and presets
- voice control
- collaboration / notification / sync infrastructure

Collapse map:

- AI coach / AI generator -> `/app/ai`, `/app/ai-gen`, `/app/smart`,
  `/app/natural-language`, `/app/protocolgen`, `/app/personalization`,
  `/app/wellness`
- body atlas / somatic maps -> `/app/atlas`, `/app/chakra-system`,
  `/app/biofeedback`, `/app/biometrics`, `/app/crossmodal`, `/app/cymatics`,
  `/app/somatic`
- multiperson session collaboration -> `/app/multiperson`, `/app/community`,
  `/app/group`, `/app/messages`, `/app/notifications`
- learning / education / research collaboration -> `/app/education`,
  `/app/studies`, `/app/research`, `/app/research-collab`, `/app/discoveries`,
  `/app/docs`
- alerts and recovery flows -> `/app/alerts`, `/app/recovery`, `/app/monitor`,
  `/app/spaceweather`, `/app/closedloop-dashboard`
- workflow automation and presets -> `/app/workflows`, `/app/presets`,
  `/app/protocols`, `/app/favorites`
- voice control -> `/app/voice-commands`, `/app/voice`
- collaboration / notification / sync infrastructure -> `/app/sync`,
  `/app/cloud`, `/app/profile`, `/app/profile-transfer`, `/app/privacy`,
  `/app/mobile-pwa`, `/app/tenant`, `/app/partners`, `/app/enterprise`

Cleanup order after parity:

- merge overlapping info surfaces
- remove duplicate compatibility language from page titles and route names
- keep the user-facing names as simple as possible without losing the
  underlying feature coverage
- keep wire-format compatibility markers such as `CCW-` join codes and
  `CCW_PROFILE_V1*` profile-transfer headers until a separate migration plan
  explicitly replaces them

Cross-wiring note:

- The AI / language / smart / protocol-generation family is already wired
  through shared APIs and runtime helpers. The remaining work there is to
  reduce vocabulary overlap and make the navigation story consistent across
  `/app/ai`, `/app/ai-gen`, `/app/natural-language`, `/app/smart`,
  `/app/protocolgen`, `/app/personalization`, and `/app/wellness`.
- The collaboration / sync / messaging family is similarly wired and should
  be cleaned up as a coherent product area rather than a set of isolated
  tabs.
- The collaboration family already has real API/store wiring across
  `/app/multiperson`, `/app/messages`, `/app/notifications`, `/app/sync`,
  `/app/cloud`, `/app/profile`, `/app/profile-transfer`, and `/app/privacy`.
  The remaining work is consolidation of naming and the navigation model, not
  route creation.
- The voice / forecasting family now shares a centralized manifest across
  `/app/voice`, `/app/voice-commands`, `/app/wellness`, `/app/predictive`,
  and `/app/temporal`. The remaining work is refinement of the supporting
  links and deeper runtime cross-wiring, not route creation.
- The research / reporting / studies family now shares a centralized manifest
  across `/app/research`, `/app/studies`, `/app/research-collab`,
  `/app/reporting`, `/app/export`, `/app/sessions`, `/app/community`,
  `/app/enterprise`, `/app/gamification`, `/app/education`,
  `/app/discoveries`, `/app/favorites`, and `/app/cloud`.
- The protocol planning family now shares a centralized manifest across
  `/app/protocolgen`, `/app/protocols`, `/app/presets`, `/app/ai`,
  `/app/ai-gen`, `/app/smart`, `/app/studies`, `/app/therapy`,
  `/app/biometrics`, `/app/marketplace-browse`, and `/app/docs`.
- The body-mapping family now shares a centralized manifest across
  `/app/atlas`, `/app/cgp`, `/app/biometrics`, `/app/biofeedback`,
  `/app/fnirs`, `/app/somatic`, `/app/vibrana`, `/app/crossmodal`,
  `/app/lazarus`, `/app/clinical`, `/app/brain-health`, and
  `/app/chakra-system`.
- `somatic` no longer repeats `Biometrics`, `Monitor`, or `Breath Pacer` in
  its top actions. Those surfaces already appear in the shared body-map or
  experience family rows, so the extra buttons were visual noise rather than
  parity debt.
- The platform/business family now shares a centralized manifest across
  `/app/billing`, `/app/enterprise`, `/app/partners`, `/app/community`,
  `/app/marketplace-browse`, `/app/developer`, `/app/tenant`, and
  `/app/mobile-pwa`.
- The community page no longer repeats `Open Group` because group sessions are
  already present in the shared social-collaboration family row.
- The experience/ritual family now shares a centralized manifest across
  `/app/audio`, `/app/av-studio`, `/app/cymatics`, `/app/xr`,
  `/app/immersive`, `/app/breathpacer`, `/app/sleep`, `/app/coherence`,
  `/app/temporal`, `/app/predictive`, `/app/monitor`, `/app/spaceweather`,
  `/app/multiperson`, `/app/recovery`, `/app/sessions`, `/app/community`,
  `/app/messages`, `/app/ssgf`, and `/app/scpn`.
- `predictive` no longer repeats `Temporal Intelligence` and `Continuous
  Monitor` in its header actions. Those surfaces already appear in the shared
  analytics/operational family rows, so the extra buttons were visual noise
  rather than parity debt.
- The messages page no longer repeats the `Open alerts` shortcut because the
  alerts surface already appears in the shared notification family row.
- The account/personalisation family now shares a centralized manifest across
  `/app/profile`, `/app/settings`, `/app/billing`, `/app/smart`, `/app/ai`,
  `/app/wellness`, `/app/analytics`, `/app/reporting`, `/app/research`,
  `/app/studies`, `/app/sleep`, `/app/temporal`, `/app/predictive`,
  `/app/spaceweather`, `/app/breathpacer`, `/app/monitor`, `/app/education`,
  `/app/discoveries`, and `/app/favorites`.
- The session-orchestration family now shares a centralized manifest across
  `/app/player`, `/app/presets`, `/app/onboarding`, `/app/group`,
  `/app/federated`, `/app/lazarus`, `/app/sessions`, `/app/community`,
  `/app/research-collab`, `/app/protocols`, `/app/protocolgen`,
  `/app/enterprise`, `/app/export`, and `/app/docs`.
- The export page now keeps only the shared session-hub launcher row. The
  second page-local row was a duplicate view of the same shortcuts and is gone.
- The voice family now shares a centralized manifest across `/app/voice`,
  `/app/voice-commands`, `/app/wellness`, `/app/predictive`, `/app/temporal`,
  `/app/reporting`, `/app/sleep`, `/app/breathpacer`, `/app/monitor`, and
  `/app/spaceweather`.
- The wellness page now uses a dedicated shared family that extends the voice
  manifest with `/app/fnirs`, `/app/lazarus`, `/app/education`,
  `/app/discoveries`, and `/app/favorites`, so the page-local duplicate launch
  row is gone.
- The engagement family now shares a centralized manifest across
  `/app/developer`, `/app/enterprise`, `/app/docs`, `/app/settings`,
  `/app/profile`, `/app/community`, `/app/research-collab`, and
  `/app/sessions`.
- The vibrana family now shares a centralized manifest across `/app/cgp`,
  `/app/cosmic`, `/app/crossmodal`, `/app/fnirs`, `/app/atlas`,
  `/app/somatic`, `/app/xr`, `/app/player`, `/app/ssgf`, `/app/cymatics`,
  `/app/developer`, `/app/docs`, and `/app/gamification`.
- The docs family now shares a centralized manifest across `/app/settings`,
  `/app/profile-transfer`, `/app/mobile-pwa`, `/app/privacy`,
  `/app/voice-commands`, `/app/natural-language`, `/app/cloud`,
  `/app/onboarding`, `/app/tenant`, `/app/atlas`, `/app/clinical`,
  `/app/somatic`, `/app/alerts`, `/app/breathpacer`, `/app/monitor`,
  `/app/favorites`, `/app/protocols`, `/app/player`, `/app/research`,
  `/app/devices`, `/app/biometrics`, `/app/developer`, `/app/gamification`,
  `/app/xr`, `/app/vibrana`, and `/app/ssgf`.
- The audio family now shares a centralized manifest across `/app/player`,
  `/app/atlas`, `/app/av-studio`, `/app/immersive`, `/app/crossmodal`,
  `/app/scpn`, and `/app/vibrana`.
- The monitoring family now shares a centralized manifest across
  `/app/clinical`, `/app/devices`, `/app/hardware`, `/app/biometrics`,
  `/app/cgm`, `/app/calibration`, `/app/monitor`, `/app/alerts`,
  `/app/evs-dashboard`, `/app/closedloop-dashboard`, and `/app/biofeedback`.
- The health insight family now shares a centralized manifest across
  `/app/brain-health`, `/app/therapy`, `/app/analytics`, `/app/smart`,
  `/app/wellness`, `/app/sleep`, `/app/breathpacer`, `/app/sessions`,
  `/app/evs-dashboard`, and `/app/predictive`.
- The remaining `Open Session Runtime` button on `brain-health` is a
  functional recommended-surface CTA, not duplicate launcher noise, because
  the page still needs a direct path to the runtime it is recommending.
- The wellness page now uses a dedicated composite of the voice family plus
  `/app/fnirs`, `/app/lazarus`, `/app/education`, `/app/discoveries`, and
  `/app/favorites`. The sleep page now uses a leaner composite that keeps the
  voice family plus `/app/education`, `/app/discoveries`, and
  `/app/favorites`, so both pages no longer hand-roll their launcher rows.
- The cymatics page now uses a dedicated composite of the cosmic-geometry
  family plus `/app/scpn` and `/app/ssgf`, so the launcher strip no longer
  hand-repeats those entries inline.
- The atlas page now uses a dedicated composite of the body-map family plus
  `/app/cymatics`, `/app/audio`, `/app/scpn`, `/app/alerts`, `/app/monitor`,
  and `/app/breathpacer`, so the top launcher row no longer hardcodes those
  links separately.
- The clinical page now uses a dedicated composite of the monitoring family
  plus `/app/reporting`, `/app/fnirs`, `/app/atlas`, `/app/gamification`,
  `/app/developer`, `/app/xr`, and `/app/vibrana`, so the header strip no
  longer hand-repeats those shortcuts.
- The reporting page now omits the redundant `Open Export` CTA because export
  already lives in the shared personalisation family, so the quick-links row is
  just the shared launcher list.
- The session hub now shares a centralized manifest across `/app/sessions`,
  `/app/workflows`, `/app/audio`, `/app/brain-health`, `/app/export`,
  `/app/research`, `/app/reporting`, `/app/enterprise`, `/app/community`,
  `/app/group`, `/app/partners`, `/app/messages`, `/app/research-collab`,
  `/app/coherence`, `/app/recovery`, `/app/sync`, `/app/notifications`,
  `/app/cloud`, `/app/settings`, and `/app/profile`.
- The workspace home no longer repeats `Enter Session Runtime` or `Open
  Protocol Library` in the hero because those destinations already appear in
  the core station grid below.
- The workspace home specialist grid no longer repeats `Brain Health`,
  `Enterprise`, `Partners Hub`, or `Messages` because those destinations
  already appear in the core station grid below.

Wire-format note:

- The remaining `CCW-` join-code marker and `CCW_PROFILE_V1*` profile-transfer
  prefixes are intentionally retained as compatibility history.
- They are not parity gaps.
- Only a dedicated protocol migration should replace them.

## Notes For Future Agents

- Treat this document as the source of truth for frontend parity planning.
- Do not let the presence of a route file be mistaken for parity completion.
- Do not remove legacy CCW Standalone references until the modern route is
  confirmed and wired.
- Keep new work on `main`.
