// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Product Module Map

export interface ProductShortcut {
	label: string;
	href: string;
	labelHint: string;
	description: string;
	icon: string;
	group: string;
}

export const productShortcuts: ProductShortcut[] = [
	{ label: 'Frequencies', href: '/app/cosmic', labelHint: 'Core wave maps', description: 'Planetary and entrainment frequency surfaces', icon: 'ƒ', group: 'Sessions' },
	{ label: 'Modulation', href: '/app/player', labelHint: 'Live controls', description: 'Carrier, beat, and output modulation inside the runtime', icon: '≈', group: 'Sessions' },
	{ label: 'Layers', href: '/app/scpn', labelHint: 'SCPN layers', description: 'Oscillator layers and phase mapping', icon: '▣', group: 'Sessions' },
	{ label: 'Safety', href: '/app/education', labelHint: 'Guidance', description: 'Protocol safety guidance and response limits', icon: '⚕', group: 'Sessions' },
	{ label: 'Light', href: '/app/cymatics', labelHint: 'AVE / visual', description: 'Light and field visualisation tools', icon: '◐', group: 'Sessions' },
	{ label: 'Favorites', href: '/app/favorites', labelHint: 'Saved launchers', description: 'Persistent launcher list for favorite protocols', icon: '★', group: 'Sessions' },
	{ label: 'AV Studio', href: '/app/immersive', labelHint: 'Immersive lab', description: 'Audio-visual immersive session controls', icon: '♬', group: 'Sessions' },
	{ label: 'Audio', href: '/app/audio', labelHint: 'Audio Lab', description: 'Binaural, chaotic, and generative audio synthesis', icon: '♪', group: 'Sessions' },
	{ label: 'Chakra System', href: '/app/chakra-system', labelHint: 'Atlas chakras', description: 'Dedicated chakra, frequency, and layer mapping surface', icon: '☸', group: 'Clinical' },
	{ label: 'Workflows', href: '/app/workflows', labelHint: 'Workflow browser', description: 'Guided session templates, recommendations, and phase control', icon: '↺', group: 'Sessions' },
	{ label: 'Brain Health', href: '/app/brain-health', labelHint: 'Brain Health', description: 'Longitudinal EVS trends, consistency, and fingerprint', icon: '📈', group: 'Clinical' },
	{ label: 'Needling', href: '/app/atlas#needling', labelHint: 'Needling', description: 'Treatment depth, angle, and contraindication guidance', icon: '➳', group: 'Clinical' },
	{ label: 'Closed-Loop Dashboard', href: '/app/closedloop-dashboard', labelHint: 'Closed loop', description: 'Biometric feedback adaptation engine', icon: '⟳', group: 'Sessions' },
	{ label: 'Presets', href: '/app/presets', labelHint: 'Saved setups', description: 'Saved presets and favorite configurations', icon: '★', group: 'Sessions' },
	{ label: 'Global Coherence', href: '/app/coherence', labelHint: 'Coherence', description: 'Global coherence events and multiperson sync orchestration', icon: '◌', group: 'Collaboration' },
	{ label: 'Sync Center', href: '/app/sync', labelHint: 'Sync', description: 'Cloud sync, offline queue, and mobile/PWA readiness', icon: '☁', group: 'Platform' },
	{ label: 'Notification Center', href: '/app/notifications', labelHint: 'Notifications', description: 'Notification delivery, reminders, and inbox management', icon: '🔔', group: 'Platform' },
	{ label: 'Cloud & Clinical Suite', href: '/app/cloud', labelHint: 'Cloud', description: 'Cloud sync, mobile, studies, consent, and compliance', icon: '☁', group: 'Platform' },
	{ label: 'Pattern Intel', href: '/app/discoveries', labelHint: 'Insights', description: 'Cross-session pattern discovery and reproducibility', icon: '✧', group: 'Intelligence' },
	{ label: 'AI Generator', href: '/app/ai-gen', labelHint: 'Generator', description: 'Protocol generation, blueprints, templates, and recommendations', icon: '✦', group: 'Intelligence' },
	{ label: 'Knowledge', href: '/app/knowledge', labelHint: 'Knowledge', description: 'Knowledge catalogue search and sync', icon: '⌕', group: 'Intelligence' },
	{ label: 'Natural Language', href: '/app/natural-language', labelHint: 'NLP', description: 'Natural language control, knowledge lookup, and effectiveness scoring', icon: '🗣', group: 'Intelligence' },
	{ label: 'Astrology', href: '/app/cgp', labelHint: 'Cosmogram', description: 'Cosmogram and transit analysis surface', icon: '☍', group: 'Intelligence' },
	{ label: 'Learn', href: '/app/education', labelHint: 'Learning', description: 'Guided explanations and protocol science', icon: '★', group: 'Intelligence' },
	{ label: 'Voice AI', href: '/app/voice', labelHint: 'Voice AI', description: 'Voice biomarkers and generative soundscapes', icon: '♪', group: 'Intelligence' },
	{ label: 'Voice Commands', href: '/app/voice-commands', labelHint: 'Commands', description: 'Voice command submission, wake detection, and intent browsing', icon: '🗣', group: 'Intelligence' },
	{ label: 'Wellness AI', href: '/app/wellness', labelHint: 'Wellness AI', description: 'Recommendations and risk assessment', icon: '♣', group: 'Intelligence' },
	{ label: 'Devices', href: '/app/devices', labelHint: 'Device matrix', description: 'Hardware attachment and signal routing', icon: '⌘', group: 'Devices' },
	{ label: 'AI Optimizer', href: '/app/ai', labelHint: 'Adaptive help', description: 'Coach and optimisation surfaces', icon: '✦', group: 'Intelligence' },
	{ label: 'Analytics', href: '/app/analytics', labelHint: 'Metrics', description: 'Session performance and trend insights', icon: '≋', group: 'Intelligence' },
	{ label: 'Profile', href: '/app/profile', labelHint: 'Account', description: 'Profile, personalization, and privacy data', icon: '◌', group: 'Platform' },
	{ label: 'Profile Transfer', href: '/app/profile-transfer', labelHint: 'Transfer', description: 'Selective export, validation, and import recovery', icon: '⇄', group: 'Platform' },
	{ label: 'Settings', href: '/app/settings', labelHint: 'Settings', description: 'Language, sync, audio, and data preferences', icon: '⚙', group: 'Platform' },
	{ label: 'Privacy', href: '/app/privacy', labelHint: 'Privacy', description: 'Consent, audit, export, and anonymisation controls', icon: '◌', group: 'Platform' },
	{ label: 'Smart', href: '/app/smart', labelHint: 'Smart', description: 'Adaptive guidance and optimisation', icon: '✦', group: 'Intelligence' },
	{ label: 'AV Studio', href: '/app/av-studio', labelHint: 'AV Studio', description: 'Multichannel audio and immersive journeys', icon: '♬', group: 'Sessions' },
	{ label: 'Protocols', href: '/app/protocols', labelHint: 'Protocols', description: 'Protocol library and launch pad', icon: '♫', group: 'Sessions' },
	{ label: 'Protocol Generator', href: '/app/protocolgen', labelHint: 'Generator', description: 'Goal-based protocol generation', icon: '✧', group: 'Intelligence' },
	{ label: 'Studies', href: '/app/studies', labelHint: 'Studies', description: 'Study management and templates', icon: '⌬', group: 'Clinical' },
	{ label: 'Therapy', href: '/app/therapy', labelHint: 'Therapy', description: 'Therapeutic exercises and mood tracking', icon: '☘', group: 'Clinical' },
	{ label: 'Biometrics', href: '/app/biometrics', labelHint: 'Biometrics', description: 'Real-time metrics and alerts', icon: '◍', group: 'Biometrics' },
	{ label: 'Biofeedback', href: '/app/biofeedback', labelHint: 'Biofeedback', description: 'Feedback loops and adaptation', icon: '↺', group: 'Biometrics' },
	{ label: 'CGM', href: '/app/cgm', labelHint: 'Glucose', description: 'Glucose readings and trend adaptation', icon: '◈', group: 'Biometrics' },
	{ label: 'Calibration', href: '/app/calibration', labelHint: 'Calibration', description: 'Baseline calibration and setup', icon: '⌘', group: 'Devices' },
	{ label: 'Cross-Modal', href: '/app/crossmodal', labelHint: 'Cross-Modal', description: 'Phase-locked audio, visual, and haptic sync', icon: '◈', group: 'Sessions' },
	{ label: 'Theta-Gamma', href: '/app/theta-gamma', labelHint: 'Coupling', description: 'Theta-gamma coupling protocols and session state', icon: 'θ', group: 'Sessions' },
	{ label: 'Multiperson Session', href: '/app/multiperson', labelHint: 'Multiperson', description: 'Shared room and collective coherence', icon: '⇄', group: 'Collaboration' },
	{ label: 'Federated', href: '/app/federated', labelHint: 'Federated', description: 'Privacy-preserving protocol evolution', icon: '⌁', group: 'Platform' },
	{ label: 'Docs', href: '/app/docs', labelHint: 'Docs', description: 'Workspace and module navigation guide', icon: '📘', group: 'Platform' },
	{ label: 'Hardware', href: '/app/hardware', labelHint: 'Hardware', description: 'Device connections and runtime alerts', icon: '⌂', group: 'Devices' },
	{ label: 'Body Atlas', href: '/app/atlas', labelHint: 'Atlas', description: 'Body atlas, meridians, and chakra mapping', icon: '☷', group: 'Clinical' },
	{ label: 'Clinical', href: '/app/clinical', labelHint: 'Clinical', description: 'Compliance, outcome recording, and FHIR export', icon: '✚', group: 'Clinical' },
	{ label: 'Developer Portal', href: '/app/developer', labelHint: 'Developer', description: 'API catalogue, keys, and tier limits', icon: '⌘', group: 'Platform' },
	{ label: 'Gamification', href: '/app/gamification', labelHint: 'Progress', description: 'Achievements, XP, and skill trees', icon: '★', group: 'Community' },
	{ label: 'WebXR', href: '/app/xr', labelHint: 'WebXR', description: 'Immersive XR environments and rooms', icon: '🥽', group: 'Sessions' },
	{ label: 'VIBRANA', href: '/app/vibrana', labelHint: 'Vibrana', description: 'Sacred geometry resonance and visual navigation', icon: '◈', group: 'Intelligence' },
	{ label: 'EVS Dashboard', href: '/app/evs-dashboard', labelHint: 'EVS', description: 'Spectral proof-of-entrainment display', icon: '≣', group: 'Clinical' },
	{ label: 'Somatic', href: '/app/somatic', labelHint: 'Somatic', description: 'Full-body somatic routing and haptic control', icon: '✤', group: 'Devices' },
	{ label: 'SSGF Simulation', href: '/app/ssgf', labelHint: 'SSGF', description: 'Coupled oscillator simulation and audio mapping', icon: '∿', group: 'Sessions' },
	{ label: 'Alerts', href: '/app/alerts', labelHint: 'Alerts', description: 'Space weather and device runtime warnings', icon: '⚠', group: 'Biometrics' },
	{ label: 'Messages', href: '/app/messages', labelHint: 'Collaboration', description: 'Realtime channels, DMs, presence, and notifications', icon: '✉', group: 'Collaboration' },
	{ label: 'Marketplace', href: '/app/marketplace-browse', labelHint: 'Plugins', description: 'Browse and install community plugins', icon: '☷', group: 'Platform' },
	{ label: 'Reports', href: '/app/reporting', labelHint: 'Reports', description: 'Clinical and compliance reports', icon: '☰', group: 'Clinical' },
	{ label: 'fNIRS', href: '/app/fnirs', labelHint: 'fNIRS', description: 'Functional near-infrared imaging', icon: '◉', group: 'Clinical' },
	{ label: 'Lazarus', href: '/app/lazarus', labelHint: 'Lazarus', description: 'Synchronization and recovery', icon: '✠', group: 'Clinical' },
	{ label: 'Community', href: '/app/community', labelHint: 'Community', description: 'Protocol marketplace and expert network', icon: '◌', group: 'Collaboration' },
	{ label: 'Group Session', href: '/app/group', labelHint: 'Group', description: 'Shared group session controls', icon: '⊕', group: 'Collaboration' },
	{ label: 'Partners Hub', href: '/app/partners', labelHint: 'Partners', description: 'Partner access and webhooks', icon: '⚭', group: 'Collaboration' },
	{ label: 'Research Collaboration', href: '/app/research-collab', labelHint: 'Research', description: 'Workspace provisioning and study coordination', icon: '☍', group: 'Collaboration' },
	{ label: 'Sessions', href: '/app/sessions', labelHint: 'Sessions', description: 'Session history and launch controls', icon: '↺', group: 'Sessions' },
	{ label: 'Export Sessions', href: '/app/export', labelHint: 'Export', description: 'Session export workflows', icon: '⇩', group: 'Clinical' },
	{ label: 'Error Recovery', href: '/app/recovery', labelHint: 'Recovery', description: 'Circuit breakers, health monitoring, and graceful degradation', icon: '⚠', group: 'Platform' },
	{ label: 'Sleep & Dreams', href: '/app/sleep', labelHint: 'Sleep', description: 'Circadian and dream protocols', icon: '☾', group: 'Wellbeing' },
	{ label: 'Temporal Intelligence', href: '/app/temporal', labelHint: 'Temporal', description: 'Cycle detection and forecasting', icon: '⌚', group: 'Intelligence' },
	{ label: 'Predictive Health', href: '/app/predictive', labelHint: 'Predictive', description: 'Risk assessment and intervention planning', icon: '◈', group: 'Clinical' },
	{ label: 'Space Weather', href: '/app/spaceweather', labelHint: 'Space Weather', description: 'Geomagnetic and HRV correlation', icon: '☄', group: 'Intelligence' },
	{ label: 'Breath Pacer', href: '/app/breathpacer', labelHint: 'Breath', description: 'Resonance tuning and coherence', icon: '〰', group: 'Wellbeing' },
	{ label: 'Continuous Monitor', href: '/app/monitor', labelHint: 'Monitor', description: 'Baseline-aware biometrics monitoring', icon: '◍', group: 'Biometrics' },
	{ label: 'Personalisation', href: '/app/personalization', labelHint: 'Profile', description: 'Adaptive profiles and protocol recommendations', icon: '◌', group: 'Intelligence' },
	{ label: 'Billing', href: '/app/billing', labelHint: 'Plan', description: 'Subscription and plan management', icon: '¤', group: 'Platform' },
	{ label: 'Tenant Console', href: '/app/tenant', labelHint: 'Tenant', description: 'White-label tenant management', icon: '⌂', group: 'Platform' },
	{ label: 'Mobile App', href: '/app/mobile-pwa', labelHint: 'Mobile', description: 'Installable mobile shell and device registration', icon: '⬚', group: 'Platform' },
	{ label: 'Onboarding', href: '/app/onboarding', labelHint: 'Onboarding', description: 'Initial setup and safety screening', icon: '→', group: 'Platform' },
	{ label: 'Cloud Clinical', href: '/app/research', labelHint: 'Study ops', description: 'Clinical and research coordination surfaces', icon: '⌬', group: 'Clinical' },
	{ label: 'Platform+', href: '/app/enterprise', labelHint: 'Ops', description: 'Enterprise and partner operations', icon: '⚑', group: 'Platform' }
];
